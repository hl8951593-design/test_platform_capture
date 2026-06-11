import { describe,expect,it } from "vitest";
import { normalizeWebSocketCapture,parseWebSocketFrame,upsertWebSocketDraft } from "./websocket";

describe("websocket capture normalization",()=>{
  it("parses JSON frames and redacts secrets",()=>{
    expect(parseWebSocketFrame('{"event":"login","token":"secret"}')).toEqual({type:"json",data:{event:"login",token:"{{token}}"}});
    expect(parseWebSocketFrame("plain text")).toEqual({type:"text",data:"plain text"});
  });
  it("maps a captured session to a platform draft",()=>{
    const draft=normalizeWebSocketCapture({id:"ws-1",requestId:"request-1",url:"wss://example.com/ws/chat?room=1",requestHeaders:{Authorization:"Bearer secret"},responseHeaders:{"Sec-WebSocket-Protocol":"json"},sentMessages:[{type:"json",data:{event:"join"}}],receivedMessages:[{type:"json",data:{event:"welcome"}}],capturedAt:"now",startedAt:0,durationMs:50},"https://example.com");
    expect(draft.path).toBe("/ws/chat?room=1");
    expect(draft.headers.Authorization).toBe("{{authorization}}");
    expect(draft.subprotocols).toEqual(["json"]);
    expect(draft.assertions).toEqual([{type:"message_count",expected:1}]);
  });
  it("updates a live websocket draft without duplicating it",()=>{
    const first=normalizeWebSocketCapture({id:"ws-1",requestId:"request-1",url:"ws://example.com/ws",requestHeaders:{},sentMessages:[],receivedMessages:[],capturedAt:"now",startedAt:0});
    const next={...first,receivedMessages:[{type:"text" as const,data:"hello"}],receiveCount:1};
    const result=upsertWebSocketDraft([first],next);
    expect(result).toHaveLength(1);
    expect(result[0].protocol==="websocket"&&result[0].receiveCount).toBe(1);
  });
});
