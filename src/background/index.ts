import { matchesHostFilter,mergeDrafts,normalizeCapture,shouldCapture,type RawHttpCapture } from "../capture/normalize";
import { normalizeWebSocketCapture,parseWebSocketFrame,upsertWebSocketDraft,type RawWebSocketCapture } from "../capture/websocket";
import type { BackgroundMessage,CaptureState } from "../types";

const STATE_KEY="capture_state";
const STATE_WRITE_DELAY_MS=150;
const WEBSOCKET_WRITE_DELAY_MS=250;
const MAX_RESPONSE_BODY_BYTES=1_000_000;
const requestMap=new Map<string,RawHttpCapture&{startedAt:number}>();
const websocketMap=new Map<string,RawWebSocketCapture>();
const websocketTimers=new Map<string,ReturnType<typeof setTimeout>>();
const intentionalDetachTabIds=new Set<number>();
let environmentBaseUrl="",platformApiBaseUrl="";
let stateCache:CaptureState|undefined;
let stateLoad:Promise<CaptureState>|undefined;
let mutationQueue:Promise<void>=Promise.resolve();
let persistenceQueue:Promise<void>=Promise.resolve();
let persistenceTimer:ReturnType<typeof setTimeout>|undefined;
let tabSwitchQueue:Promise<void>=Promise.resolve();

async function readState():Promise<CaptureState>{
  if(stateCache)return stateCache;
  stateLoad??=chrome.storage.local.get(STATE_KEY).then(result=>result[STATE_KEY] as CaptureState??{active:false,drafts:[]});
  stateCache=await stateLoad;
  return stateCache;
}

function broadcastState(state:CaptureState){chrome.runtime.sendMessage({type:"capture:changed",state}).catch(()=>undefined)}

function flushState(){
  if(persistenceTimer){clearTimeout(persistenceTimer);persistenceTimer=undefined}
  const snapshot=stateCache;
  if(!snapshot)return persistenceQueue;
  persistenceQueue=persistenceQueue.then(async()=>{await chrome.storage.local.set({[STATE_KEY]:snapshot});broadcastState(snapshot)});
  return persistenceQueue
}

function scheduleStateWrite(immediate=false){
  if(immediate)return flushState();
  if(!persistenceTimer)persistenceTimer=setTimeout(()=>void flushState(),STATE_WRITE_DELAY_MS);
  return Promise.resolve();
}

function updateState(updater:(state:CaptureState)=>CaptureState,immediate=false):Promise<CaptureState>{
  let result:CaptureState;
  const task=mutationQueue.then(async()=>{result=updater(await readState());stateCache=result;await scheduleStateWrite(immediate)});
  mutationQueue=task.then(()=>undefined,()=>undefined);
  return task.then(()=>result!);
}

async function currentState(){await mutationQueue;return readState()}
async function activeTab(){const[tab]=await chrome.tabs.query({active:true,currentWindow:true});if(!tab?.id)throw new Error("无法获取当前标签页");return tab}

async function enableNetwork(tabId:number){
  await chrome.debugger.sendCommand({tabId},"Network.enable",{maxResourceBufferSize:1_000_000,maxTotalBufferSize:5_000_000});
  await chrome.debugger.sendCommand({tabId},"Network.setCacheDisabled",{cacheDisabled:true});
}

async function attachTab(tab:chrome.tabs.Tab){
  if(!tab.id)throw new Error("无法获取当前标签页");
  await chrome.debugger.attach({tabId:tab.id},"1.3");
  try{await enableNetwork(tab.id)}catch(error){await chrome.debugger.detach({tabId:tab.id}).catch(()=>undefined);throw error}
}

async function clearInFlightCaptures(){
  for(const requestId of [...websocketMap.keys()])await persistWebSocket(requestId);
  requestMap.clear();
  websocketMap.clear();
  for(const timer of websocketTimers.values())clearTimeout(timer);
  websocketTimers.clear();
}

async function switchCaptureTab(tabId:number){
  const state=await currentState();
  if(!state.active||state.tabId===tabId)return;
  const tab=await chrome.tabs.get(tabId);
  await clearInFlightCaptures();
  if(state.tabId){
    intentionalDetachTabIds.add(state.tabId);
    try{await chrome.debugger.detach({tabId:state.tabId})}catch{/* The previous tab may already be closed or detached. */}
    finally{intentionalDetachTabIds.delete(state.tabId)}
  }
  try{
    await attachTab(tab);
    await updateState(current=>({...current,tabId:tab.id,tabTitle:tab.title,error:undefined}),true);
  }catch(error){
    const message=error instanceof Error?error.message:String(error);
    await updateState(current=>({...current,tabId:undefined,tabTitle:tab.title,error:`当前标签页无法采集：${message}`}),true);
  }
}

function queueTabSwitch(tabId:number){
  tabSwitchQueue=tabSwitchQueue.then(()=>switchCaptureTab(tabId),()=>switchCaptureTab(tabId));
  return tabSwitchQueue
}

async function startCapture(message:Extract<BackgroundMessage,{type:"capture:start"}>){
  const current=await currentState();
  if(current.active)return current;
  const tab=await activeTab();
  environmentBaseUrl=message.environmentBaseUrl??"";
  platformApiBaseUrl=message.platformApiBaseUrl??"";
  await attachTab(tab);
  return updateState(state=>({active:true,tabId:tab.id,tabTitle:tab.title,startedAt:new Date().toISOString(),captureId:message.captureId,environmentBaseUrl,platformApiBaseUrl,hostFilters:message.hostFilters??[],drafts:state.drafts,error:undefined}),true);
}

async function persistWebSocket(requestId:string,closed=false){
  const timer=websocketTimers.get(requestId);
  if(timer){clearTimeout(timer);websocketTimers.delete(requestId)}
  const item=websocketMap.get(requestId);
  if(!item)return;
  item.durationMs=Math.round(performance.now()-item.startedAt);
  const draft=normalizeWebSocketCapture(item,environmentBaseUrl);
  await updateState(current=>{
    const existing=current.drafts.find(entry=>entry.protocol==="websocket"&&entry.fingerprint===draft.fingerprint);
    const draftId=existing?.id??draft.id;
    const scenarioEvents=!current.scenarioRecordingActive||current.scenarioEvents?.some(event=>event.id===item.id)?current.scenarioEvents:[...(current.scenarioEvents??[]),{id:item.id,draftId,occurredAt:item.capturedAt,tabId:current.tabId,tabTitle:current.tabTitle}];
    return{...current,drafts:upsertWebSocketDraft(current.drafts,draft),scenarioEvents}
  },closed);
  if(closed)websocketMap.delete(requestId);
}

function scheduleWebSocketPersist(requestId:string){
  if(websocketTimers.has(requestId))return;
  websocketTimers.set(requestId,setTimeout(()=>void persistWebSocket(requestId),WEBSOCKET_WRITE_DELAY_MS));
}

async function stopCapture(){
  await tabSwitchQueue;
  await clearInFlightCaptures();
  const state=await currentState();
  if(state.tabId){
    intentionalDetachTabIds.add(state.tabId);
    try{await chrome.debugger.detach({tabId:state.tabId})}catch{/* The tab may already be closed or detached. */}
    finally{intentionalDetachTabIds.delete(state.tabId)}
  }
  return updateState(current=>({...current,active:false,tabId:undefined,tabTitle:undefined,environmentBaseUrl:undefined,platformApiBaseUrl:undefined,scenarioRecordingActive:false,error:undefined}),true)
}

chrome.runtime.onInstalled.addListener(()=>{chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true}).catch(()=>undefined)});
chrome.tabs.onActivated.addListener(({tabId})=>{void queueTabSwitch(tabId)});
chrome.tabs.onUpdated.addListener((tabId,changeInfo,tab)=>{
  if(changeInfo.status!=="loading"&&changeInfo.status!=="complete"&&!changeInfo.title)return;
  void currentState().then(state=>{
    if(!state.active||!tab.active)return;
    if(state.tabId!==tabId)return queueTabSwitch(tabId);
    if(changeInfo.title)void updateState(current=>({...current,tabTitle:tab.title}),true);
  })
});
chrome.debugger.onDetach.addListener(async source=>{
  if(!source.tabId||intentionalDetachTabIds.has(source.tabId))return;
  const state=await currentState();
  if(state.active&&state.tabId===source.tabId)await updateState(current=>({...current,tabId:undefined,error:"当前标签页的调试连接已断开，切换或刷新页面后将自动重试。"}),true)
});
chrome.debugger.onEvent.addListener(async(source,method,params)=>{
  const state=await readState();
  if(!state.active||source.tabId!==state.tabId)return;
  environmentBaseUrl=state.environmentBaseUrl??environmentBaseUrl;
  platformApiBaseUrl=state.platformApiBaseUrl??platformApiBaseUrl;
  const payload=params as Record<string,any>;
  if(method==="Network.requestWillBeSent"){
    const request=payload.request as Record<string,any>;
    if(!shouldCapture(request.url,request.method,payload.type,platformApiBaseUrl,state.hostFilters))return;
    requestMap.set(payload.requestId,{id:crypto.randomUUID(),method:request.method,url:request.url,requestHeaders:request.headers??{},postData:request.postData,capturedAt:new Date().toISOString(),startedAt:performance.now()});
    return
  }
  if(method==="Network.responseReceived"){
    const item=requestMap.get(payload.requestId);
    if(item){item.responseStatus=payload.response.status;item.responseHeaders=payload.response.headers;item.mimeType=payload.response.mimeType}
    return
  }
  if(method==="Network.loadingFinished"){
    const item=requestMap.get(payload.requestId);
    if(!item)return;
    item.durationMs=Math.round(performance.now()-item.startedAt);
    if(typeof payload.encodedDataLength!=="number"||payload.encodedDataLength<=MAX_RESPONSE_BODY_BYTES){
      try{const response=await chrome.debugger.sendCommand(source,"Network.getResponseBody",{requestId:payload.requestId}) as {body?:string;base64Encoded?:boolean};if(!response.base64Encoded)item.responseBody=response.body}catch{/* Response body may have been evicted. */}
    }
    requestMap.delete(payload.requestId);
    const draft=normalizeCapture(item,environmentBaseUrl);
    await updateState(current=>{
      const existing=current.drafts.find(entry=>entry.protocol==="http"&&entry.fingerprint===draft.fingerprint);
      const scenarioEvents=current.scenarioRecordingActive?[...(current.scenarioEvents??[]),{id:draft.id,draftId:existing?.id??draft.id,occurredAt:draft.capturedAt,tabId:current.tabId,tabTitle:current.tabTitle}]:current.scenarioEvents;
      return{...current,drafts:mergeDrafts(current.drafts,draft),scenarioEvents}
    });
    return
  }
  if(method==="Network.loadingFailed"){requestMap.delete(payload.requestId);return}
  if(method==="Network.webSocketCreated"&&matchesHostFilter(payload.url,state.hostFilters)&&(!platformApiBaseUrl||!payload.url.startsWith(platformApiBaseUrl))){
    websocketMap.set(payload.requestId,{id:crypto.randomUUID(),requestId:payload.requestId,url:payload.url,requestHeaders:{},sentMessages:[],receivedMessages:[],capturedAt:new Date().toISOString(),startedAt:performance.now()});
    return
  }
  if(method==="Network.webSocketWillSendHandshakeRequest"){const item=websocketMap.get(payload.requestId);if(item)item.requestHeaders=payload.request?.headers??{};return}
  if(method==="Network.webSocketHandshakeResponseReceived"){const item=websocketMap.get(payload.requestId);if(item){item.responseHeaders=payload.response?.headers??{};scheduleWebSocketPersist(payload.requestId)}return}
  if(method==="Network.webSocketFrameSent"){const item=websocketMap.get(payload.requestId);if(item){item.sentMessages.push(parseWebSocketFrame(payload.response?.payloadData??"",payload.response?.opcode));scheduleWebSocketPersist(payload.requestId)}return}
  if(method==="Network.webSocketFrameReceived"){const item=websocketMap.get(payload.requestId);if(item){item.receivedMessages.push(parseWebSocketFrame(payload.response?.payloadData??"",payload.response?.opcode));scheduleWebSocketPersist(payload.requestId)}return}
  if(method==="Network.webSocketClosed"||method==="Network.webSocketFrameError")await persistWebSocket(payload.requestId,true)
});

chrome.runtime.onMessage.addListener((message:BackgroundMessage,_sender,sendResponse)=>{
  const run=async()=>{
    if(message.type==="capture:get")return currentState();
    if(message.type==="capture:start")return startCapture(message);
    if(message.type==="capture:stop")return stopCapture();
    if(message.type==="capture:clear")return updateState(state=>({...state,drafts:[],scenarioRecordingActive:false,scenarioName:undefined,scenarioStartedAt:undefined,scenarioEvents:[]}),true);
    if(message.type==="capture:update")return updateState(state=>({...state,drafts:state.drafts.map(item=>item.id===message.draft.id?message.draft:item)}),true);
    if(message.type==="capture:replace")return updateState(state=>({...state,drafts:message.drafts}),true);
    if(message.type==="capture:remove")return updateState(state=>({...state,drafts:state.drafts.filter(item=>item.id!==message.id)}),true);
    if(message.type==="scenario:start"){const state=await currentState();if(!state.active)throw new Error("请先开始接口采集");return updateState(current=>({...current,scenarioRecordingActive:true,scenarioName:message.name?.trim()||current.scenarioName||`场景录制 ${new Date().toLocaleString("zh-CN")}`,scenarioStartedAt:current.scenarioStartedAt??new Date().toISOString(),scenarioEvents:current.scenarioEvents??[]}),true)}
    if(message.type==="scenario:stop")return updateState(state=>({...state,scenarioRecordingActive:false}),true);
    if(message.type==="scenario:rename")return updateState(state=>({...state,scenarioName:message.name.trim()||state.scenarioName}),true);
    if(message.type==="scenario:update-event")return updateState(state=>({...state,scenarioEvents:(state.scenarioEvents??[]).map(item=>item.id===message.event.id?message.event:item)}),true);
    if(message.type==="scenario:remove-event")return updateState(state=>({...state,scenarioEvents:(state.scenarioEvents??[]).filter(item=>item.id!==message.id)}),true);
    if(message.type==="scenario:clear")return updateState(state=>({...state,scenarioRecordingActive:false,scenarioName:undefined,scenarioStartedAt:undefined,scenarioEvents:[]}),true);
    return currentState()
  };
  run().then(data=>sendResponse({ok:true,data})).catch((error:Error)=>sendResponse({ok:false,error:error.message}));
  return true
});
