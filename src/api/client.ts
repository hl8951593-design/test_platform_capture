import type { AuthSession,BatchAiResult,CaptureScenarioDraft,EnvironmentOption,HttpDraft,InterfaceAnalysis,ProjectOption,TestDraft,WebSocketDraft } from "../types";
import { sessionStorage } from "../storage";
interface Envelope<T>{code:number;message:string;data:T}
const base=(value:string)=>value.trim().replace(/\/+$/,"");
async function parse<T>(response:Response):Promise<T>{const payload=await response.json().catch(()=>null) as Envelope<T>|{detail?:string;message?:string}|null;if(!response.ok)throw new Error(payload&&(String("detail"in payload?payload.detail??"":payload.message??"").trim())||"平台请求失败");return payload&&"data"in payload?payload.data:payload as T}
const publicRequest=<T>(api:string,path:string,init:RequestInit)=>fetch(`${base(api)}${path}`,{...init,headers:{"Content-Type":"application/json",...init.headers}}).then(parse<T>);
async function authRequest<T>(path:string,init:RequestInit={}){let session=await sessionStorage.get();if(!session)throw new Error("请先连接 TestAuto 平台");const send=()=>fetch(`${base(session!.apiBaseUrl)}${path}`,{...init,headers:{"Content-Type":"application/json",Authorization:`Bearer ${session!.accessToken}`,...init.headers}});let response=await send();if(response.status===401&&session.refreshToken){const refreshed=await publicRequest<{access_token:string;refresh_token?:string;token_type?:string;user?:AuthSession["user"]}>(session.apiBaseUrl,"/auth/refresh",{method:"POST",body:JSON.stringify({refresh_token:session.refreshToken})});session={...session,accessToken:refreshed.access_token,refreshToken:refreshed.refresh_token??session.refreshToken,tokenType:refreshed.token_type??session.tokenType,user:refreshed.user??session.user};await sessionStorage.set(session);response=await send()}return parse<T>(response)}
export async function login(apiBaseUrl:string,account:string,password:string){const result=await publicRequest<{access_token:string;refresh_token:string;token_type:string;user:AuthSession["user"]}>(apiBaseUrl,"/auth/login",{method:"POST",body:JSON.stringify({account,password})});const session={apiBaseUrl:base(apiBaseUrl),accessToken:result.access_token,refreshToken:result.refresh_token,tokenType:result.token_type,user:result.user};await sessionStorage.set(session);return session}
export async function listProjects():Promise<ProjectOption[]>{const result=await authRequest<Array<Record<string,unknown>>>("/projects");return result.map(item=>({id:Number(item.id??item.project_id),name:String(item.name??item.title)}))}
export async function listEnvironments(projectId:number):Promise<EnvironmentOption[]>{const result=await authRequest<Array<Record<string,unknown>>>(`/environment-configs?project_id=${projectId}`);return result.map(item=>({id:Number(item.id??item.environment_id),name:String(item.name),baseUrl:String(item.base_url??""),isDefault:item.is_default===true}))}
const httpPayload=(draft:HttpDraft,environmentId:number)=>({environment_id:environmentId,environment_ids:[environmentId],method:draft.method,path:draft.path,headers:draft.headers,query_params:draft.queryParams,body_type:draft.bodyType,body:draft.body,assertions:draft.assertions,extractors:draft.extractors});
const websocketPayload=(draft:WebSocketDraft,environmentId:number)=>({environment_id:environmentId,environment_ids:[environmentId],path:draft.path,headers:draft.headers,subprotocols:draft.subprotocols,messages:draft.messages,receive_count:draft.receiveCount,connect_timeout_ms:draft.connectTimeoutMs,receive_timeout_ms:draft.receiveTimeoutMs,assertions:draft.assertions,extractors:draft.extractors});
export function executeDraft(projectId:number,environmentId:number,draft:TestDraft){const endpoint=draft.protocol==="http"?"/test-cases/execute-unsaved":"/websocket-test-cases/execute-unsaved";const body=draft.protocol==="http"?httpPayload(draft,environmentId):websocketPayload(draft,environmentId);return authRequest<Record<string,unknown>>(`${endpoint}?project_id=${projectId}`,{method:"POST",body:JSON.stringify(body)})}
export function importDraft(projectId:number,environmentId:number,draft:TestDraft){const endpoint=draft.protocol==="http"?"/test-cases":"/websocket-test-cases";const body=draft.protocol==="http"?httpPayload(draft,environmentId):websocketPayload(draft,environmentId);return authRequest<Record<string,unknown>>(`${endpoint}?project_id=${projectId}`,{method:"POST",body:JSON.stringify({name:draft.name,description:`由 Chrome 插件采集：${draft.sourceUrl}`,...body})})}
export function generateAiCases(projectId:number,environmentId:number,draft:TestDraft,captureId?:number){if(captureId&&draft.remoteEntryId)return authRequest<{cases:Array<Record<string,unknown>>;source_summary?:string;warnings?:string[]}>(`/ai/browser-captures/${captureId}/entries/${draft.remoteEntryId}/generate-cases?project_id=${projectId}`,{method:"POST",body:JSON.stringify({generate_count:5,include_assertions:true,extra_requirements:"生成正常、异常和边界用例，并识别动态变量。"})});if(draft.protocol==="websocket"){const websocket_text=JSON.stringify({connection:{url:draft.sourceUrl,headers:draft.headers,subprotocols:draft.subprotocols},sent_messages:draft.messages,received_messages:draft.receivedMessages},null,2);return authRequest<{cases:Array<Record<string,unknown>>;source_summary?:string;warnings?:string[]}>(`/ai/websocket-test-cases/generate?project_id=${projectId}&environment_id=${environmentId}`,{method:"POST",body:JSON.stringify({websocket_text,generate_count:5,include_assertions:true,extra_requirements:"覆盖握手鉴权、消息顺序、异常消息和接收超时。"})})}const interface_text=JSON.stringify({request:{method:draft.method,url:draft.sourceUrl,headers:draft.headers,query:draft.queryParams,body:draft.body},response:{status:draft.responseStatus,body:draft.responseBody}},null,2);return authRequest<{cases:Array<Record<string,unknown>>;source_summary?:string;warnings?:string[]}>(`/ai/test-cases/generate?project_id=${projectId}&environment_id=${environmentId}`,{method:"POST",body:JSON.stringify({interface_text,request_method:draft.method,generate_count:5,include_assertions:true,extra_requirements:"生成正常、异常和边界用例；识别动态变量；避免对动态字段生成固定值断言。"})})}
export function analyzeInterface(projectId:number,environmentId:number,draft:TestDraft,captureId?:number){const options={analysis_focus:["semantics","data_structure","test_points","risks","automation"],include_examples:true};if(captureId&&draft.remoteEntryId)return authRequest<InterfaceAnalysis>(`/ai/browser-captures/${captureId}/entries/${draft.remoteEntryId}/analyze?project_id=${projectId}`,{method:"POST",body:JSON.stringify(options)});return authRequest<InterfaceAnalysis>(`/ai/browser-captures/analyze?project_id=${projectId}&environment_id=${environmentId}`,{method:"POST",body:JSON.stringify({protocol:draft.protocol,draft_data:draft,...options})})}

export function createBrowserCapture(projectId:number,environmentId:number){
  return authRequest<{id:number}>(`/browser-captures?project_id=${projectId}`,{method:"POST",body:JSON.stringify({environment_id:environmentId,name:`浏览器采集 ${new Date().toLocaleString("zh-CN")}`})});
}

function captureEntry(draft:TestDraft){
  const request_data=draft.protocol==="http"?{headers:draft.headers,query_params:draft.queryParams,body_type:draft.bodyType,body:draft.body}:{headers:draft.headers,subprotocols:draft.subprotocols,messages:draft.messages};
  const response_data=draft.protocol==="http"?{status_code:draft.responseStatus,headers:draft.responseHeaders,body:draft.responseBody,duration_ms:draft.durationMs}:{headers:draft.responseHeaders,received_messages:draft.receivedMessages,duration_ms:draft.durationMs};
  return{client_entry_id:draft.id,protocol:draft.protocol,fingerprint:draft.fingerprint,name:draft.name,method:draft.method,path:draft.path,source_url:draft.sourceUrl,request_data,response_data,draft_data:draft,status:draft.status,captured_at:draft.capturedAt};
}

export function syncBrowserCapture(projectId:number,captureId:number,drafts:TestDraft[]){
  if(drafts.length===0)return Promise.resolve([]);
  return authRequest<Array<{id:number;client_entry_id:string}>>(`/browser-captures/${captureId}/entries/batch?project_id=${projectId}`,{method:"POST",body:JSON.stringify({entries:drafts.map(captureEntry)})});
}

export function finishBrowserCapture(projectId:number,captureId:number){
  return authRequest<Record<string,unknown>>(`/browser-captures/${captureId}?project_id=${projectId}`,{method:"PUT",body:JSON.stringify({status:"stopped"})});
}

export function updateBrowserCaptureEntry(projectId:number,captureId:number,entryId:number,payload:Record<string,unknown>){
  return authRequest<Record<string,unknown>>(`/browser-captures/${captureId}/entries/${entryId}?project_id=${projectId}`,{method:"PUT",body:JSON.stringify(payload)});
}

export function generateBatchAiCases(projectId:number,captureId:number,entryIds:number[]){
  return authRequest<{results:BatchAiResult[];success_count:number}>(`/ai/browser-captures/${captureId}/generate-cases?project_id=${projectId}`,{method:"POST",body:JSON.stringify({entry_ids:entryIds,generate_count:5,include_assertions:true,extra_requirements:"为每个接口生成正常、异常和边界用例，并识别动态变量。"})});
}

export function generateCaptureScenario(projectId:number,captureId:number,entryIds:number[]){
  return authRequest<CaptureScenarioDraft>(`/ai/browser-captures/${captureId}/generate-scenario?project_id=${projectId}`,{method:"POST",body:JSON.stringify({entry_ids:entryIds})});
}

export function diagnoseExecution(projectId:number,draft:TestDraft,result:Record<string,unknown>){
  return authRequest<Record<string,unknown>>(`/ai/executions/diagnose?project_id=${projectId}`,{method:"POST",body:JSON.stringify({protocol:draft.protocol,draft_data:draft,execution_data:result})});
}

export function createScenarioFromCapture(projectId:number,environmentId:number,draft:CaptureScenarioDraft,sourceDrafts:TestDraft[]){
  const steps=buildScenarioSteps(draft,sourceDrafts);
  return authRequest<Record<string,unknown>>(`/scenarios?project_id=${projectId}`,{method:"POST",body:JSON.stringify({name:draft.name,description:draft.description,environment_id:environmentId,tags:["chrome-capture","ai-draft"],steps,datasets:[]})});
}

export function buildScenarioSteps(draft:CaptureScenarioDraft,sourceDrafts:TestDraft[]){
  const byEntry=new Map(sourceDrafts.filter(item=>item.remoteEntryId&&item.importedCaseId).map(item=>[item.remoteEntryId!,item]));
  const orderByEntry=new Map(draft.steps.map((step,index)=>[Number(step.entry_id),index+1]));
  return draft.steps.map((step,index)=>{
    const source=byEntry.get(Number(step.entry_id));
    if(!source?.importedCaseId)throw new Error(`步骤 ${String(step.name??index+1)} 尚未导入正式用例`);
    const config:Record<string,unknown>={};
    for(const relation of draft.relations.filter(item=>item.consumer_entry_id===Number(step.entry_id))){
      const producerOrder=orderByEntry.get(relation.producer_entry_id);
      if(!producerOrder)continue;
      setScenarioConfigValue(config,source,relation.request_path,`{{step_${producerOrder}.${relation.response_path}}}`);
    }
    return{id:`capture-${String(step.entry_id)}`,kind:source.protocol==="websocket"?"websocket_case":"api_case",reference_id:source.importedCaseId,name:source.name,method:source.method,path:source.path,config,continue_on_failure:false};
  });
}

function setScenarioConfigValue(config:Record<string,unknown>,source:TestDraft,path:string,value:string){
  const parts=path.split(".").filter(Boolean),root=parts.shift();
  if(!root)return;
  if(!(root in config)){
    const sourceValue=root==="query_params"&&source.protocol==="http"?source.queryParams:(source as unknown as Record<string,unknown>)[root];
    config[root]=sourceValue===undefined?{}:JSON.parse(JSON.stringify(sourceValue));
  }
  let cursor=config[root] as Record<string,unknown>;
  for(const part of parts.slice(0,-1)){const next=cursor[part];cursor[part]=next&&typeof next==="object"?next:{};cursor=cursor[part] as Record<string,unknown>}
  if(parts.length)cursor[parts[parts.length-1]]=value;
}
