export type BodyType = "none"|"json"|"form_urlencoded"|"multipart"|"raw_text"|"raw_json";
export type DraftStatus = "captured"|"approved"|"imported"|"ignored"|"failed";
export interface SessionUser { id:number; username:string; account:string }
export interface AuthSession { apiBaseUrl:string; accessToken:string; refreshToken:string; tokenType:string; user:SessionUser }
export interface ProjectOption { id:number; name:string }
export interface EnvironmentOption { id:number; name:string; baseUrl:string; isDefault:boolean }
export interface AssertionConfig { type:"status_code"|"body_contains"|"json_equals"; expected:unknown; path?:string }
export interface ExtractorConfig { name:string; path:string }
export interface DraftBase { id:string; remoteEntryId?:number; importedCaseId?:number; fingerprint:string; count:number; status:DraftStatus; name:string; sourceUrl:string; method:string; path:string; headers:Record<string,string>; capturedAt:string }
export interface HttpDraft extends DraftBase { protocol:"http"; queryParams:Record<string,string>; bodyType:BodyType; body:unknown; responseStatus?:number; responseHeaders:Record<string,string>; responseBody?:unknown; durationMs?:number; assertions:AssertionConfig[]; extractors:ExtractorConfig[] }
export interface WebSocketMessage { type:"text"|"json"; data:unknown }
export interface WebSocketAssertion { type:"message_count"|"message_contains"|"message_json_equals"; expected:unknown; message_index?:number; path?:string }
export interface WebSocketExtractor { name:string; message_index:number; path:string }
export interface WebSocketDraft extends DraftBase { protocol:"websocket"; method:"WS"; subprotocols:string[]; messages:WebSocketMessage[]; receivedMessages:WebSocketMessage[]; responseHeaders:Record<string,string>; receiveCount:number; connectTimeoutMs:number; receiveTimeoutMs:number; assertions:WebSocketAssertion[]; extractors:WebSocketExtractor[]; durationMs?:number }
export type TestDraft = HttpDraft|WebSocketDraft;
export interface CaptureState { active:boolean; tabId?:number; tabTitle?:string; startedAt?:string; captureId?:number; drafts:TestDraft[]; error?:string }
export type BackgroundMessage = {type:"capture:get"}|{type:"capture:start";environmentBaseUrl?:string;platformApiBaseUrl?:string;captureId?:number}|{type:"capture:stop"}|{type:"capture:clear"}|{type:"capture:update";draft:TestDraft}|{type:"capture:replace";drafts:TestDraft[]}|{type:"capture:remove";id:string};
export interface BatchAiResult { entry_id:number; ok:boolean; result?:{cases:Array<Record<string,unknown>>;source_summary?:string;warnings?:string[]}; error?:string }
export interface CaptureRelation { producer_entry_id:number; producer_name:string; response_path:string; consumer_entry_id:number; consumer_name:string; request_path:string; variable:string; replacement:string; confidence:number }
export interface CaptureScenarioDraft { name:string; description:string; capture_id:number; steps:Array<Record<string,unknown>>; relations:CaptureRelation[]; warnings:string[] }
