import { sanitizeHeaders } from "./normalize";
import type { TestDraft,WebSocketDraft,WebSocketMessage } from "../types";

export interface RawWebSocketCapture {
  id:string;
  requestId:string;
  url:string;
  requestHeaders:Record<string,string>;
  responseHeaders?:Record<string,string>;
  sentMessages:WebSocketMessage[];
  receivedMessages:WebSocketMessage[];
  capturedAt:string;
  startedAt:number;
  durationMs?:number;
}

function hash(value:string){let result=2166136261;for(let index=0;index<value.length;index+=1)result=Math.imul(result^value.charCodeAt(index),16777619);return(result>>>0).toString(16)}
function secretKey(key:string){return /authorization|cookie|token|password|secret|api[-_]?key|session/i.test(key)}
function redact(value:unknown,key=""):unknown{if(secretKey(key))return`{{${key.replace(/[^a-z0-9_]/gi,"_").toLowerCase()}}}`;if(Array.isArray(value))return value.map(item=>redact(item));if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).map(([nested,item])=>[nested,redact(item,nested)]));return value}
function websocketOrigin(environmentBaseUrl:string){try{const url=new URL(environmentBaseUrl);return `${url.protocol==="https:"?"wss:":"ws:"}//${url.host}`}catch{return""}}

export function parseWebSocketFrame(payloadData:string,opcode?:number):WebSocketMessage{
  if(opcode===2)return{type:"text",data:"{{binary_message_omitted}}"};
  try{return{type:"json",data:redact(JSON.parse(payloadData))}}catch{return{type:"text",data:payloadData.slice(0,100_000)}}
}

export function normalizeWebSocketCapture(raw:RawWebSocketCapture,environmentBaseUrl?:string):WebSocketDraft{
  const url=new URL(raw.url);
  const path=environmentBaseUrl&&websocketOrigin(environmentBaseUrl)===url.origin?`${url.pathname}${url.search}`:raw.url;
  const protocolHeader=Object.entries(raw.responseHeaders??{}).find(([key])=>key.toLowerCase()==="sec-websocket-protocol")?.[1];
  return{protocol:"websocket",id:raw.id,fingerprint:hash(`WS:${url.pathname}`),count:1,status:"captured",name:`WS ${url.pathname}`,sourceUrl:raw.url,method:"WS",path,headers:sanitizeHeaders(raw.requestHeaders),responseHeaders:sanitizeHeaders(raw.responseHeaders??{}),subprotocols:protocolHeader?[protocolHeader]:[],messages:raw.sentMessages,receivedMessages:raw.receivedMessages,receiveCount:raw.receivedMessages.length,connectTimeoutMs:10_000,receiveTimeoutMs:10_000,assertions:[{type:"message_count",expected:raw.receivedMessages.length}],extractors:[],durationMs:raw.durationMs,capturedAt:raw.capturedAt}
}

export function upsertWebSocketDraft(drafts:TestDraft[],next:WebSocketDraft){
  const existing=drafts.find(item=>item.protocol==="websocket"&&item.fingerprint===next.fingerprint);
  if(!existing)return[next,...drafts];
  return drafts.map(item=>item.id===existing.id?{...next,id:existing.id,count:existing.count}:item);
}
