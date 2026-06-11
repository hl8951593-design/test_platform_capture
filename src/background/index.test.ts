import { afterEach,beforeEach,describe,expect,it,vi } from "vitest";

import type { CaptureState } from "../types";

describe("background capture performance",()=>{
  let onEvent:(source:chrome.debugger.Debuggee,method:string,params?:object)=>Promise<void>;
  let onActivated:(activeInfo:{tabId:number;windowId:number})=>void;
  let onMessage:(message:any,sender:any,sendResponse:(response:any)=>void)=>boolean;
  let storageGet:ReturnType<typeof vi.fn>,storageSet:ReturnType<typeof vi.fn>,runtimeSend:ReturnType<typeof vi.fn>,sendCommand:ReturnType<typeof vi.fn>,attach:ReturnType<typeof vi.fn>,detach:ReturnType<typeof vi.fn>;

  beforeEach(async()=>{
    vi.useFakeTimers();
    vi.resetModules();
    const state:CaptureState={active:true,tabId:1,hostFilters:["example.test"],drafts:[]};
    storageGet=vi.fn(async()=>({capture_state:state}));
    storageSet=vi.fn(async()=>undefined);
    runtimeSend=vi.fn(async()=>undefined);
    sendCommand=vi.fn(async()=>({body:"{}",base64Encoded:false}));
    attach=vi.fn(async()=>undefined);
    detach=vi.fn(async()=>undefined);
    vi.stubGlobal("chrome",{
      storage:{local:{get:storageGet,set:storageSet}},
      runtime:{sendMessage:runtimeSend,onInstalled:{addListener:vi.fn()},onMessage:{addListener:vi.fn(listener=>{onMessage=listener})}},
      sidePanel:{setPanelBehavior:vi.fn(async()=>undefined)},
      tabs:{
        query:vi.fn(async()=>[]),
        get:vi.fn(async(tabId:number)=>({id:tabId,title:`Tab ${tabId}`,active:true})),
        onActivated:{addListener:vi.fn(listener=>{onActivated=listener})},
        onUpdated:{addListener:vi.fn()},
      },
      debugger:{
        attach,detach,
        sendCommand,
        onDetach:{addListener:vi.fn()},
        onEvent:{addListener:vi.fn((listener)=>{onEvent=listener})},
      },
    });
    await import("./index");
  });

  afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals()});

  it("loads state once and coalesces burst HTTP writes",async()=>{
    for(let index=0;index<5;index+=1){
      const requestId=`request-${index}`;
      await onEvent({tabId:1},"Network.requestWillBeSent",{requestId,type:"Fetch",request:{url:`https://example.test/api/items/${index}`,method:"GET",headers:{}}});
      await onEvent({tabId:1},"Network.responseReceived",{requestId,response:{status:200,headers:{},mimeType:"application/json"}});
      await onEvent({tabId:1},"Network.loadingFinished",{requestId});
    }
    expect(storageGet).toHaveBeenCalledTimes(1);
    expect(storageSet).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(150);
    expect(storageSet).toHaveBeenCalledTimes(1);
    expect(runtimeSend).toHaveBeenCalledTimes(1);
  });

  it("coalesces burst WebSocket frames before updating state",async()=>{
    await onEvent({tabId:1},"Network.webSocketCreated",{requestId:"ws-1",url:"wss://example.test/ws"});
    for(let index=0;index<20;index+=1)await onEvent({tabId:1},"Network.webSocketFrameReceived",{requestId:"ws-1",response:{payloadData:JSON.stringify({index}),opcode:1}});
    expect(storageSet).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(399);
    expect(storageSet).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(storageSet).toHaveBeenCalledTimes(1);
  });

  it("does not load oversized response bodies into extension memory",async()=>{
    await onEvent({tabId:1},"Network.requestWillBeSent",{requestId:"large",type:"Fetch",request:{url:"https://example.test/api/export",method:"GET",headers:{}}});
    await onEvent({tabId:1},"Network.responseReceived",{requestId:"large",response:{status:200,headers:{},mimeType:"application/json"}});
    await onEvent({tabId:1},"Network.loadingFinished",{requestId:"large",encodedDataLength:2_000_000});
    expect(sendCommand).not.toHaveBeenCalled();
  });

  it("ignores requests outside the configured host filter",async()=>{
    await onEvent({tabId:1},"Network.requestWillBeSent",{requestId:"ignored",type:"Fetch",request:{url:"https://other.test/api/items",method:"GET",headers:{}}});
    await onEvent({tabId:1},"Network.responseReceived",{requestId:"ignored",response:{status:200,headers:{},mimeType:"application/json"}});
    await onEvent({tabId:1},"Network.loadingFinished",{requestId:"ignored"});
    await vi.advanceTimersByTimeAsync(150);
    expect(sendCommand).not.toHaveBeenCalled();
    expect(storageSet).not.toHaveBeenCalled();
  });

  it("records completed requests only after explicit scenario start",async()=>{
    await onEvent({tabId:1},"Network.requestWillBeSent",{requestId:"before",type:"Fetch",request:{url:"https://example.test/api/before",method:"GET",headers:{}}});
    await onEvent({tabId:1},"Network.loadingFinished",{requestId:"before"});
    await vi.advanceTimersByTimeAsync(150);
    expect(storageSet).toHaveBeenLastCalledWith({capture_state:expect.not.objectContaining({scenarioEvents:expect.anything()})});
    await new Promise<void>(resolve=>onMessage({type:"scenario:start"},{},()=>resolve()));
    await onEvent({tabId:1},"Network.requestWillBeSent",{requestId:"step-1",type:"Fetch",request:{url:"https://example.test/api/login",method:"POST",headers:{}}});
    await onEvent({tabId:1},"Network.responseReceived",{requestId:"step-1",response:{status:200,headers:{},mimeType:"application/json"}});
    await onEvent({tabId:1},"Network.loadingFinished",{requestId:"step-1"});
    await vi.advanceTimersByTimeAsync(150);
    expect(storageSet).toHaveBeenCalledWith({capture_state:expect.objectContaining({scenarioEvents:[expect.objectContaining({draftId:expect.any(String)})]})});
  });

  it("supports renaming and deleting recorded scenario steps",async()=>{
    await new Promise<void>(resolve=>onMessage({type:"scenario:start"},{},()=>resolve()));
    await onEvent({tabId:1},"Network.requestWillBeSent",{requestId:"step-edit",type:"Fetch",request:{url:"https://example.test/api/items",method:"GET",headers:{}}});
    await onEvent({tabId:1},"Network.loadingFinished",{requestId:"step-edit"});
    await vi.advanceTimersByTimeAsync(150);
    const recorded=storageSet.mock.calls.at(-1)?.[0].capture_state.scenarioEvents[0];
    await new Promise<void>(resolve=>onMessage({type:"scenario:update-event",event:{...recorded,name:"查询商品"}},{},()=>resolve()));
    expect(storageSet).toHaveBeenLastCalledWith({capture_state:expect.objectContaining({scenarioEvents:[expect.objectContaining({name:"查询商品"})]})});
    await new Promise<void>(resolve=>onMessage({type:"scenario:remove-event",id:recorded.id},{},()=>resolve()));
    expect(storageSet).toHaveBeenLastCalledWith({capture_state:expect.objectContaining({scenarioEvents:[]})});
  });

  it("resumes scenario recording without clearing existing steps",async()=>{
    await new Promise<void>(resolve=>onMessage({type:"scenario:start"},{},()=>resolve()));
    await onEvent({tabId:1},"Network.requestWillBeSent",{requestId:"resume-step",type:"Fetch",request:{url:"https://example.test/api/items",method:"GET",headers:{}}});
    await onEvent({tabId:1},"Network.loadingFinished",{requestId:"resume-step"});
    await new Promise<void>(resolve=>onMessage({type:"scenario:stop"},{},()=>resolve()));
    await new Promise<void>(resolve=>onMessage({type:"scenario:start"},{},()=>resolve()));
    expect(storageSet).toHaveBeenLastCalledWith({capture_state:expect.objectContaining({scenarioRecordingActive:true,scenarioEvents:[expect.objectContaining({draftId:expect.any(String)})]})});
  });

  it("moves capture to the newly activated tab and disables its cache",async()=>{
    onActivated({tabId:2,windowId:1});
    await vi.waitFor(()=>expect(attach).toHaveBeenCalledWith({tabId:2},"1.3"));
    expect(detach).toHaveBeenCalledWith({tabId:1});
    expect(sendCommand).toHaveBeenCalledWith({tabId:2},"Network.enable",expect.any(Object));
    expect(sendCommand).toHaveBeenCalledWith({tabId:2},"Network.setCacheDisabled",{cacheDisabled:true});
    expect(storageSet).toHaveBeenCalledWith({capture_state:expect.objectContaining({active:true,tabId:2,tabTitle:"Tab 2"})});
  });
});
