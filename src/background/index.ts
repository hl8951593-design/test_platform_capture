import { mergeDrafts,normalizeCapture,shouldCapture,type RawHttpCapture } from "../capture/normalize";
import { normalizeWebSocketCapture,parseWebSocketFrame,upsertWebSocketDraft,type RawWebSocketCapture } from "../capture/websocket";
import type { BackgroundMessage,CaptureState } from "../types";

const STATE_KEY="capture_state";
const STATE_WRITE_DELAY_MS=150;
const WEBSOCKET_WRITE_DELAY_MS=250;
const MAX_RESPONSE_BODY_BYTES=1_000_000;
const requestMap=new Map<string,RawHttpCapture&{startedAt:number}>();
const websocketMap=new Map<string,RawWebSocketCapture>();
const websocketTimers=new Map<string,ReturnType<typeof setTimeout>>();
let environmentBaseUrl="",platformApiBaseUrl="";
let stateCache:CaptureState|undefined;
let stateLoad:Promise<CaptureState>|undefined;
let mutationQueue:Promise<void>=Promise.resolve();
let persistenceQueue:Promise<void>=Promise.resolve();
let persistenceTimer:ReturnType<typeof setTimeout>|undefined;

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

async function startCapture(message:Extract<BackgroundMessage,{type:"capture:start"}>){
  const current=await currentState();
  if(current.active)return current;
  const tab=await activeTab();
  environmentBaseUrl=message.environmentBaseUrl??"";
  platformApiBaseUrl=message.platformApiBaseUrl??"";
  await chrome.debugger.attach({tabId:tab.id!},"1.3");
  const active=await updateState(state=>({active:true,tabId:tab.id,tabTitle:tab.title,startedAt:new Date().toISOString(),captureId:message.captureId,drafts:state.drafts}),true);
  try{await chrome.debugger.sendCommand({tabId:tab.id!},"Network.enable",{maxResourceBufferSize:1_000_000,maxTotalBufferSize:5_000_000});return active}catch(error){await chrome.debugger.detach({tabId:tab.id!}).catch(()=>undefined);await updateState(state=>({...state,active:false,tabId:undefined}),true);throw error}
}

async function persistWebSocket(requestId:string,closed=false){
  const timer=websocketTimers.get(requestId);
  if(timer){clearTimeout(timer);websocketTimers.delete(requestId)}
  const item=websocketMap.get(requestId);
  if(!item)return;
  item.durationMs=Math.round(performance.now()-item.startedAt);
  const draft=normalizeWebSocketCapture(item,environmentBaseUrl);
  await updateState(current=>({...current,drafts:upsertWebSocketDraft(current.drafts,draft)}),closed);
  if(closed)websocketMap.delete(requestId);
}

function scheduleWebSocketPersist(requestId:string){
  if(websocketTimers.has(requestId))return;
  websocketTimers.set(requestId,setTimeout(()=>void persistWebSocket(requestId),WEBSOCKET_WRITE_DELAY_MS));
}

async function stopCapture(){
  for(const requestId of [...websocketMap.keys()])await persistWebSocket(requestId);
  const state=await currentState();
  if(state.tabId)await chrome.debugger.detach({tabId:state.tabId}).catch(()=>undefined);
  requestMap.clear();
  websocketMap.clear();
  for(const timer of websocketTimers.values())clearTimeout(timer);
  websocketTimers.clear();
  return updateState(current=>({...current,active:false,tabId:undefined}),true)
}

chrome.runtime.onInstalled.addListener(()=>{chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true}).catch(()=>undefined)});
chrome.debugger.onDetach.addListener(async source=>{const state=await currentState();if(state.tabId===source.tabId)await updateState(current=>({...current,active:false,tabId:undefined}),true)});
chrome.debugger.onEvent.addListener(async(source,method,params)=>{
  const state=await readState();
  if(!state.active||source.tabId!==state.tabId)return;
  const payload=params as Record<string,any>;
  if(method==="Network.requestWillBeSent"){
    const request=payload.request as Record<string,any>;
    if(!shouldCapture(request.url,request.method,payload.type,platformApiBaseUrl))return;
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
    await updateState(current=>({...current,drafts:mergeDrafts(current.drafts,draft)}));
    return
  }
  if(method==="Network.loadingFailed"){requestMap.delete(payload.requestId);return}
  if(method==="Network.webSocketCreated"&&(!platformApiBaseUrl||!payload.url.startsWith(platformApiBaseUrl))){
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
    if(message.type==="capture:clear")return updateState(state=>({...state,drafts:[]}),true);
    if(message.type==="capture:update")return updateState(state=>({...state,drafts:state.drafts.map(item=>item.id===message.draft.id?message.draft:item)}),true);
    if(message.type==="capture:replace")return updateState(state=>({...state,drafts:message.drafts}),true);
    if(message.type==="capture:remove")return updateState(state=>({...state,drafts:state.drafts.filter(item=>item.id!==message.id)}),true);
    return currentState()
  };
  run().then(data=>sendResponse({ok:true,data})).catch((error:Error)=>sendResponse({ok:false,error:error.message}));
  return true
});
