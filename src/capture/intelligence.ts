import type { DraftClassification,LocalDependency,ScenarioEvent,TestDraft } from "../types";

const GENERIC_SEGMENTS=new Set(["api","v1","v2","v3","rest","service","services"]);
const CATEGORY_LABELS:Record<DraftClassification["category"],string>={auth:"认证",query:"查询",create:"创建",update:"更新",delete:"删除",upload:"上传",download:"下载",realtime:"实时通信",action:"业务操作"};

export function classifyDraft(draft:TestDraft):DraftClassification{
  const lower=`${draft.name} ${draft.path}`.toLowerCase();
  let category:DraftClassification["category"]="action";
  if(draft.protocol==="websocket")category="realtime";
  else if(/login|logout|auth|token|session|signin|signout/.test(lower))category="auth";
  else if(/upload|import/.test(lower))category="upload";
  else if(/download|export/.test(lower))category="download";
  else if(draft.method==="GET"||/search|query|list|detail/.test(lower))category="query";
  else if(draft.method==="POST")category="create";
  else if(["PUT","PATCH"].includes(draft.method))category="update";
  else if(draft.method==="DELETE")category="delete";
  const segments=pathSegments(draft.path);
  const domain=segments.find(item=>!GENERIC_SEGMENTS.has(item)&&!looksDynamic(item))??"通用";
  const tags=[draft.protocol.toUpperCase(),draft.method,domain,CATEGORY_LABELS[category]];
  return{category,categoryLabel:CATEGORY_LABELS[category],domain,tags:Array.from(new Set(tags))}
}

export function detectDependencies(drafts:TestDraft[],events:ScenarioEvent[]=[]):LocalDependency[]{
  const order=orderedScenarioDrafts(drafts,events).map(item=>item.draft),relations:LocalDependency[]=[];
  for(let consumerIndex=1;consumerIndex<order.length;consumerIndex+=1){
    const consumer=order[consumerIndex],consumerValues=requestValues(consumer);
    for(let producerIndex=0;producerIndex<consumerIndex;producerIndex+=1){
      const producer=order[producerIndex];
      if(producer.id===consumer.id)continue;
      for(const produced of responseValues(producer)){
        if(!usableValue(produced.value))continue;
        for(const consumed of consumerValues){
          if(!valueMatches(consumed.value,produced.value))continue;
          const id=`${producer.id}:${produced.path}->${consumer.id}:${consumed.path}`;
          if(relations.some(item=>item.id===id))continue;
          relations.push({id,producerDraftId:producer.id,consumerDraftId:consumer.id,producerPath:produced.path,consumerPath:consumed.path,variable:variableName(produced.path),confidence:normalized(consumed.value)===normalized(produced.value)?0.95:0.85})
        }
      }
    }
  }
  return relations
}

export function orderedScenarioDrafts(drafts:TestDraft[],events:ScenarioEvent[]=[]){
  const byId=new Map(drafts.map(item=>[item.id,item]));
  if(events.length)return events.map(event=>({event,draft:byId.get(event.draftId)})).filter((item):item is {event:ScenarioEvent;draft:TestDraft}=>Boolean(item.draft));
  return [...drafts].sort((a,b)=>a.capturedAt.localeCompare(b.capturedAt)).map(draft=>({event:{id:draft.id,draftId:draft.id,occurredAt:draft.capturedAt} as ScenarioEvent,draft}))
}

function pathSegments(path:string){try{return new URL(path,"https://local.invalid").pathname.split("/").filter(Boolean).map(item=>item.toLowerCase())}catch{return path.split(/[/?#]/).filter(Boolean).map(item=>item.toLowerCase())}}
function looksDynamic(value:string){return /^\d+$|^[0-9a-f-]{16,}$/i.test(value)||value.startsWith("{")||value.startsWith(":")}
function flatten(value:unknown,prefix:string):Array<{path:string;value:string}>{if(value===undefined||value===null)return[];if(Array.isArray(value))return value.flatMap((item,index)=>flatten(item,`${prefix}.${index}`));if(typeof value==="object")return Object.entries(value as Record<string,unknown>).flatMap(([key,item])=>flatten(item,`${prefix}.${key}`));return[{path:prefix,value:String(value)}]}
function requestValues(draft:TestDraft){if(draft.protocol==="http")return[...flatten(draft.headers,"headers"),...flatten(draft.queryParams,"query"),...flatten(draft.body,"body"),...pathSegments(draft.sourceUrl).map((value,index)=>({path:`path.${index}`,value}))];return[...flatten(draft.headers,"headers"),...flatten(draft.messages,"messages")]}
function responseValues(draft:TestDraft){return draft.protocol==="http"?[...flatten(draft.responseHeaders,"response.headers"),...flatten(draft.responseBody,"response.body")]:[...flatten(draft.responseHeaders,"response.headers"),...flatten(draft.receivedMessages,"response.messages")]}
function normalized(value:string){return value.trim().replace(/^Bearer\s+/i,"").trim().replace(/^["']|["']$/g,"").trim().replace(/\s+/g," ")}
function usableValue(value:string){const item=normalized(value);return item.length>=4&&item.length<=200&&!["true","false","null","undefined","application/json"].includes(item.toLowerCase())&&!item.startsWith("{{")&&!/^\d{1,3}$/.test(item)}
function valueMatches(consumer:string,producer:string){const source=normalized(producer),target=normalized(consumer);return target===source||target.includes(source)}
function variableName(path:string){return path.split(".").filter(Boolean).pop()?.replace(/[^a-z0-9_]/gi,"_").toLowerCase()??"value"}
