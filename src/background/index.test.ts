import { afterEach,beforeEach,describe,expect,it,vi } from "vitest";

import type { CaptureState } from "../types";

describe("background capture performance",()=>{
  let onEvent:(source:chrome.debugger.Debuggee,method:string,params?:object)=>Promise<void>;
  let storageGet:ReturnType<typeof vi.fn>,storageSet:ReturnType<typeof vi.fn>,runtimeSend:ReturnType<typeof vi.fn>,sendCommand:ReturnType<typeof vi.fn>;

  beforeEach(async()=>{
    vi.useFakeTimers();
    vi.resetModules();
    const state:CaptureState={active:true,tabId:1,drafts:[]};
    storageGet=vi.fn(async()=>({capture_state:state}));
    storageSet=vi.fn(async()=>undefined);
    runtimeSend=vi.fn(async()=>undefined);
    sendCommand=vi.fn(async()=>({body:"{}",base64Encoded:false}));
    vi.stubGlobal("chrome",{
      storage:{local:{get:storageGet,set:storageSet}},
      runtime:{sendMessage:runtimeSend,onInstalled:{addListener:vi.fn()},onMessage:{addListener:vi.fn()}},
      sidePanel:{setPanelBehavior:vi.fn(async()=>undefined)},
      tabs:{query:vi.fn(async()=>[])},
      debugger:{
        attach:vi.fn(async()=>undefined),detach:vi.fn(async()=>undefined),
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
});
