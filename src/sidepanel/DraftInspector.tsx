import { useEffect,useMemo,useState } from "react";
import type { ReactNode } from "react";
import { Bot,CloudUpload,Play,Plus,Save,ScanSearch,Trash2,X } from "lucide-react";

import type { AssertionConfig,ExtractorConfig,HttpDraft,TestDraft,WebSocketAssertion,WebSocketDraft,WebSocketExtractor,WebSocketMessage } from "../types";

type TabId="params"|"requestHeaders"|"body"|"connection"|"sent"|"assertions"|"extractors"|"responseHeaders"|"responseBody"|"received";
type FieldRow={id:string;path:string;value:string};

export function DraftInspector({draft,busy,onClose,onUpdate,onExecute,onAnalyze,onAi,onImport}:{draft:TestDraft;busy:boolean;onClose:()=>void;onUpdate:(draft:TestDraft)=>void;onExecute:()=>void;onAnalyze:()=>void;onAi:()=>void;onImport:()=>void}){
  const[editing,setEditing]=useState(draft),[activeTab,setActiveTab]=useState<TabId>(draft.protocol==="http"?"params":"connection");
  useEffect(()=>{setEditing(draft);setActiveTab(draft.protocol==="http"?"params":"connection")},[draft]);
  const actualTabs:Array<[TabId,string,number]>=editing.protocol==="http"?[
    ["params","查询参数",Object.keys(editing.queryParams).length],["requestHeaders","请求头",Object.keys(editing.headers).length],
    ["body","请求体",editing.bodyType==="none"?0:1],["assertions","断言",editing.assertions.length],["extractors","提取器",editing.extractors.length],
    ["responseHeaders","响应头",Object.keys(editing.responseHeaders).length],["responseBody","响应体",editing.responseBody===undefined?0:1],
  ]:[
    ["connection","连接设置",1],["requestHeaders","握手请求头",Object.keys(editing.headers).length],["sent","发送消息",editing.messages.length],
    ["assertions","断言",editing.assertions.length],["extractors","提取器",editing.extractors.length],["responseHeaders","握手响应头",Object.keys(editing.responseHeaders).length],["received","接收消息",editing.receivedMessages.length],
  ];
  return <aside className="inspector">
    <header><div><span className={`method method-${draft.method.toLowerCase()}`}>{draft.method}</span><div className="inspector-title"><h2>{draft.protocol==="http"?"HTTP 接口草稿":"WebSocket 会话草稿"}</h2><small>{draft.status==="imported"?"已导入正式用例":draft.status==="approved"?"已审阅通过":"待审阅"}</small></div></div><button className="icon-button" title="关闭" onClick={onClose}><X size={17}/></button></header>
    <div className="inspector-body">
      <section className="draft-summary">
        <label>用例名称<input value={editing.name} onChange={event=>setEditing({...editing,name:event.target.value})}/></label>
        <label>请求路径<input value={editing.path} onChange={event=>setEditing({...editing,path:event.target.value})}/></label>
        <div className="summary-metrics"><span><small>状态码 / 消息数</small><strong>{editing.protocol==="http"?editing.responseStatus??"-":editing.receivedMessages.length}</strong></span><span><small>耗时</small><strong>{editing.durationMs??0} ms</strong></span><span><small>采集次数</small><strong>{editing.count}</strong></span></div>
      </section>
      <nav className="detail-tabs" aria-label="草稿详情页签">{actualTabs.map(([id,label,count])=><button key={id} className={activeTab===id?"active":""} onClick={()=>setActiveTab(id as TabId)}><span>{label}</span>{count>0&&<b>{count}</b>}</button>)}</nav>
      <section className="detail-panel">{renderTab(editing,activeTab,setEditing)}</section>
    </div>
    <footer><button className="secondary-button" disabled={busy} onClick={()=>onUpdate(editing)}><Save size={15}/>保存</button><button className="secondary-button" disabled={busy} onClick={onExecute}><Play size={15}/>调试</button><button className="ai-button" disabled={busy} onClick={onAnalyze}><ScanSearch size={15}/>AI 分析</button><button className="ai-button" disabled={busy} onClick={onAi}><Bot size={15}/>AI 生成</button><button className="primary-button" disabled={busy||draft.status==="imported"} onClick={onImport}><CloudUpload size={15}/>{draft.status==="imported"?"已导入":"导入"}</button></footer>
  </aside>
}

function renderTab(draft:TestDraft,tab:TabId,onChange:(draft:TestDraft)=>void){
  if(tab==="requestHeaders")return <KeyValueEditor title={draft.protocol==="http"?"请求头":"WebSocket 握手请求头"} value={draft.headers} onChange={headers=>onChange({...draft,headers})}/>;
  if(tab==="responseHeaders")return <KeyValueEditor title={draft.protocol==="http"?"响应头":"WebSocket 握手响应头"} value={draft.responseHeaders} readOnly/>;
  if(draft.protocol==="http"){
    if(tab==="params")return <KeyValueEditor title="查询参数" value={draft.queryParams} onChange={queryParams=>onChange({...draft,queryParams})}/>;
    if(tab==="body")return <HttpBodyEditor draft={draft} onChange={onChange}/>;
    if(tab==="assertions")return <HttpAssertionEditor value={draft.assertions} onChange={assertions=>onChange({...draft,assertions})}/>;
    if(tab==="extractors")return <HttpExtractorEditor value={draft.extractors} onChange={extractors=>onChange({...draft,extractors})}/>;
    if(tab==="responseBody")return <StructuredViewer title="响应体" value={draft.responseBody}/>;
  }else{
    if(tab==="connection")return <ConnectionEditor draft={draft} onChange={onChange}/>;
    if(tab==="sent")return <MessageEditor title="发送消息" value={draft.messages} onChange={messages=>onChange({...draft,messages})}/>;
    if(tab==="received")return <MessageEditor title="接收消息" value={draft.receivedMessages} readOnly/>;
    if(tab==="assertions")return <WsAssertionEditor value={draft.assertions} onChange={assertions=>onChange({...draft,assertions})}/>;
    if(tab==="extractors")return <WsExtractorEditor value={draft.extractors} onChange={extractors=>onChange({...draft,extractors})}/>;
  }
  return <StructuredViewer title="暂无数据" value={undefined}/>
}

function PanelHead({title,hint,onAdd}:{title:string;hint:string;onAdd?:()=>void}){return <div className="detail-panel-head"><div><strong>{title}</strong><small>{hint}</small></div>{onAdd&&<button className="secondary-button compact" onClick={onAdd}><Plus size={14}/>添加</button>}</div>}

function KeyValueEditor({title,value,onChange,readOnly=false}:{title:string;value:Record<string,string>;onChange?:(value:Record<string,string>)=>void;readOnly?:boolean}){
  const rows=Object.entries(value);
  const update=(index:number,key:string,next:string)=>{const entries=[...rows];entries[index]=[key,next];onChange?.(Object.fromEntries(entries.filter(([name])=>name.trim())))};
  return <div><PanelHead title={title} hint={readOnly?"采集到的实际数据":"可修改字段名称和值"} onAdd={readOnly?undefined:()=>onChange?.({...value,"":""})}/>{rows.length===0?<EmptyRows text={`暂无${title}`}/>:<div className="field-table"><div className="field-table-head"><span>名称</span><span>值</span>{!readOnly&&<span/>}</div>{rows.map(([key,item],index)=><div className="field-table-row" key={`${key}-${index}`}>{readOnly?<code>{key}</code>:<input value={key} placeholder="字段名称" onChange={event=>update(index,event.target.value,item)}/>} {readOnly?<span>{item}</span>:<input value={item} placeholder="字段值" onChange={event=>update(index,key,event.target.value)}/>} {!readOnly&&<button title="删除" onClick={()=>onChange?.(Object.fromEntries(rows.filter((_,row)=>row!==index)))}><Trash2 size={14}/></button>}</div>)}</div>}</div>
}

function HttpBodyEditor({draft,onChange}:{draft:HttpDraft;onChange:(draft:TestDraft)=>void}){
  const parsedRawJson=draft.bodyType==="raw_json"?parseJsonStructure(draft.body):undefined;
  return <div><PanelHead title="请求体" hint="根据 Body 类型使用结构化字段或文本方式编辑"/><label className="body-type-field">Body 类型<select value={draft.bodyType} onChange={event=>onChange({...draft,bodyType:event.target.value as HttpDraft["bodyType"],body:event.target.value==="none"?null:draft.body})}><option value="none">无请求体</option><option value="json">JSON 字段</option><option value="form_urlencoded">表单字段</option><option value="multipart">Multipart 字段</option><option value="raw_text">原始文本</option><option value="raw_json">JSON 文本</option></select></label>{draft.bodyType==="none"?<EmptyRows text="当前请求没有 Body"/>:draft.bodyType==="raw_text"?<textarea className="plain-body-editor" value={String(draft.body??"")} onChange={event=>onChange({...draft,body:event.target.value})}/>:draft.bodyType==="raw_json"?(parsedRawJson!==undefined?<StructuredValueEditor value={parsedRawJson} onChange={body=>onChange({...draft,body:JSON.stringify(body)})}/>:<div><div className="parse-warning">该 JSON 文本无法解析，修正后可切换为字段视图。</div><textarea className="plain-body-editor" value={String(draft.body??"")} onChange={event=>onChange({...draft,body:event.target.value})}/></div>):draft.bodyType==="multipart"&&typeof draft.body!=="object"?<EmptyRows text="Multipart 内容在浏览器采集阶段已省略，可手动切换类型补充字段"/>:<StructuredValueEditor value={draft.body} onChange={body=>onChange({...draft,body})}/>}</div>
}

function StructuredValueEditor({value,onChange}:{value:unknown;onChange:(value:unknown)=>void}){
  const rows=useMemo(()=>flattenValue(value),[value]);const update=(index:number,patch:Partial<FieldRow>)=>{const next=rows.map((row,rowIndex)=>rowIndex===index?{...row,...patch}:row);onChange(inflateRows(next))};
  return <div>{rows.length===0?<EmptyRows text="暂无结构化字段"/>:<div className="field-table"><div className="field-table-head"><span>字段路径</span><span>值</span><span/></div>{rows.map((row,index)=><div className="field-table-row" key={row.id}><input value={row.path} placeholder="例如 data.id" onChange={event=>update(index,{path:event.target.value})}/><input value={row.value} placeholder="字段值" onChange={event=>update(index,{value:event.target.value})}/><button title="删除" onClick={()=>onChange(inflateRows(rows.filter((_,rowIndex)=>rowIndex!==index)))}><Trash2 size={14}/></button></div>)}</div>}<button className="secondary-button add-field" onClick={()=>onChange(inflateRows([...rows,{id:crypto.randomUUID(),path:"new_field",value:""}]))}><Plus size={14}/>添加字段</button></div>
}

function StructuredViewer({title,value}:{title:string;value:unknown}){
  const rows=useMemo(()=>flattenValue(value),[value]);
  if(typeof value==="string")return <div><PanelHead title={title} hint="文本内容"/><div className="text-viewer">{value||"暂无内容"}</div></div>;
  return <div><PanelHead title={title} hint="按字段路径展开，便于定位响应数据"/>{rows.length===0?<EmptyRows text={`暂无${title}`}/>:<div className="field-table readonly"><div className="field-table-head"><span>字段路径</span><span>值</span></div>{rows.map(row=><div className="field-table-row" key={row.id}><code>{row.path}</code><span>{row.value}</span></div>)}</div>}</div>
}

function HttpAssertionEditor({value,onChange}:{value:AssertionConfig[];onChange:(value:AssertionConfig[])=>void}){
  return <RuleEditor title="HTTP 断言" hint="配置状态码、响应文本或响应字段断言" onAdd={()=>onChange([...value,{type:"status_code",expected:200}])}>{value.map((item,index)=><div className="rule-card" key={index}><select value={item.type} onChange={event=>onChange(value.map((row,rowIndex)=>rowIndex===index?{...row,type:event.target.value as AssertionConfig["type"]}:row))}><option value="status_code">状态码等于</option><option value="body_contains">响应体包含</option><option value="json_equals">响应字段等于</option></select>{item.type==="json_equals"&&<input value={item.path??""} placeholder="响应字段路径" onChange={event=>onChange(value.map((row,rowIndex)=>rowIndex===index?{...row,path:event.target.value}:row))}/>}<input value={stringValue(item.expected)} placeholder="期望值" onChange={event=>onChange(value.map((row,rowIndex)=>rowIndex===index?{...row,expected:parseScalar(event.target.value)}:row))}/><RemoveButton onClick={()=>onChange(value.filter((_,row)=>row!==index))}/></div>)}</RuleEditor>
}

function HttpExtractorEditor({value,onChange}:{value:ExtractorConfig[];onChange:(value:ExtractorConfig[])=>void}){
  return <RuleEditor title="HTTP 提取器" hint="从响应字段中提取场景变量" onAdd={()=>onChange([...value,{name:"",path:""}])}>{value.map((item,index)=><div className="rule-card extractor" key={index}><input value={item.name} placeholder="变量名称" onChange={event=>onChange(value.map((row,rowIndex)=>rowIndex===index?{...row,name:event.target.value}:row))}/><input value={item.path} placeholder="响应字段路径，例如 data.token" onChange={event=>onChange(value.map((row,rowIndex)=>rowIndex===index?{...row,path:event.target.value}:row))}/><RemoveButton onClick={()=>onChange(value.filter((_,row)=>row!==index))}/></div>)}</RuleEditor>
}

function ConnectionEditor({draft,onChange}:{draft:WebSocketDraft;onChange:(draft:TestDraft)=>void}){return <div><PanelHead title="连接设置" hint="WebSocket 子协议、消息接收数量和超时时间"/><div className="connection-grid"><label>子协议<input value={draft.subprotocols.join(", ")} onChange={event=>onChange({...draft,subprotocols:event.target.value.split(",").map(item=>item.trim()).filter(Boolean)})}/></label><label>接收消息数<input type="number" min={0} value={draft.receiveCount} onChange={event=>onChange({...draft,receiveCount:Number(event.target.value)})}/></label><label>连接超时（ms）<input type="number" min={1} value={draft.connectTimeoutMs} onChange={event=>onChange({...draft,connectTimeoutMs:Number(event.target.value)})}/></label><label>接收超时（ms）<input type="number" min={1} value={draft.receiveTimeoutMs} onChange={event=>onChange({...draft,receiveTimeoutMs:Number(event.target.value)})}/></label></div></div>}

function MessageEditor({title,value,onChange,readOnly=false}:{title:string;value:WebSocketMessage[];onChange?:(value:WebSocketMessage[])=>void;readOnly?:boolean}){
  return <div><PanelHead title={title} hint={readOnly?"采集到的实际消息":"按发送顺序配置消息"} onAdd={readOnly?undefined:()=>onChange?.([...value,{type:"json",data:{}}])}/>{value.length===0?<EmptyRows text={`暂无${title}`}/>:<div className="message-list">{value.map((message,index)=><article className="message-card" key={index}><header><b>消息 {index+1}</b>{readOnly?<span>{message.type.toUpperCase()}</span>:<><select value={message.type} onChange={event=>onChange?.(value.map((item,row)=>row===index?{...item,type:event.target.value as WebSocketMessage["type"]}:item))}><option value="json">JSON 字段</option><option value="text">文本</option></select><RemoveButton onClick={()=>onChange?.(value.filter((_,row)=>row!==index))}/></>}</header>{message.type==="json"?readOnly?<StructuredViewer title="消息字段" value={message.data}/>:<StructuredValueEditor value={message.data} onChange={data=>onChange?.(value.map((item,row)=>row===index?{...item,data}:item))}/>:readOnly?<div className="text-viewer">{String(message.data)}</div>:<textarea className="plain-body-editor" value={String(message.data)} onChange={event=>onChange?.(value.map((item,row)=>row===index?{...item,data:event.target.value}:item))}/>}</article>)}</div>}</div>
}

function WsAssertionEditor({value,onChange}:{value:WebSocketAssertion[];onChange:(value:WebSocketAssertion[])=>void}){
  return <RuleEditor title="WebSocket 断言" hint="配置消息数量、文本或消息字段断言" onAdd={()=>onChange([...value,{type:"message_count",expected:1}])}>{value.map((item,index)=><div className="rule-card ws-rule" key={index}><select value={item.type} onChange={event=>onChange(value.map((row,rowIndex)=>rowIndex===index?{...row,type:event.target.value as WebSocketAssertion["type"]}:row))}><option value="message_count">消息数量</option><option value="message_contains">消息包含</option><option value="message_json_equals">消息字段等于</option></select><input type="number" min={0} value={item.message_index??0} placeholder="消息序号" onChange={event=>onChange(value.map((row,rowIndex)=>rowIndex===index?{...row,message_index:Number(event.target.value)}:row))}/>{item.type==="message_json_equals"&&<input value={item.path??""} placeholder="消息字段路径" onChange={event=>onChange(value.map((row,rowIndex)=>rowIndex===index?{...row,path:event.target.value}:row))}/>}<input value={stringValue(item.expected)} placeholder="期望值" onChange={event=>onChange(value.map((row,rowIndex)=>rowIndex===index?{...row,expected:parseScalar(event.target.value)}:row))}/><RemoveButton onClick={()=>onChange(value.filter((_,row)=>row!==index))}/></div>)}</RuleEditor>
}

function WsExtractorEditor({value,onChange}:{value:WebSocketExtractor[];onChange:(value:WebSocketExtractor[])=>void}){
  return <RuleEditor title="WebSocket 提取器" hint="从指定接收消息中提取场景变量" onAdd={()=>onChange([...value,{name:"",message_index:0,path:""}])}>{value.map((item,index)=><div className="rule-card ws-extractor" key={index}><input value={item.name} placeholder="变量名称" onChange={event=>onChange(value.map((row,rowIndex)=>rowIndex===index?{...row,name:event.target.value}:row))}/><input type="number" min={0} value={item.message_index} placeholder="消息序号" onChange={event=>onChange(value.map((row,rowIndex)=>rowIndex===index?{...row,message_index:Number(event.target.value)}:row))}/><input value={item.path} placeholder="消息字段路径" onChange={event=>onChange(value.map((row,rowIndex)=>rowIndex===index?{...row,path:event.target.value}:row))}/><RemoveButton onClick={()=>onChange(value.filter((_,row)=>row!==index))}/></div>)}</RuleEditor>
}

function RuleEditor({title,hint,onAdd,children}:{title:string;hint:string;onAdd:()=>void;children:ReactNode}){return <div><PanelHead title={title} hint={hint} onAdd={onAdd}/><div className="rule-list">{children}<EmptyRows text="点击添加配置规则" onlyWhenEmpty/></div></div>}
function RemoveButton({onClick}:{onClick:()=>void}){return <button className="remove-field" title="删除" onClick={onClick}><Trash2 size={14}/></button>}
function EmptyRows({text,onlyWhenEmpty=false}:{text:string;onlyWhenEmpty?:boolean}){return <div className={`structured-empty ${onlyWhenEmpty?"empty-fallback":""}`}>{text}</div>}

function flattenValue(value:unknown,prefix=""):FieldRow[]{
  if(value===undefined||value===null)return prefix?[{id:prefix,path:prefix,value:value===null?"null":""}]:[];
  if(Array.isArray(value))return value.flatMap((item,index)=>flattenValue(item,prefix?`${prefix}.${index}`:String(index)));
  if(typeof value==="object")return Object.entries(value as Record<string,unknown>).flatMap(([key,item])=>flattenValue(item,prefix?`${prefix}.${key}`:key));
  return[{id:prefix||"value",path:prefix||"value",value:stringValue(value)}]
}
function inflateRows(rows:FieldRow[]){
  const firstPart=rows[0]?.path.split(".").filter(Boolean)[0];
  const root:Record<string,unknown>|unknown[]=isArrayIndex(firstPart)?[]:{};
  for(const row of rows){
    const parts=row.path.split(".").filter(Boolean);
    if(!parts.length)continue;
    let cursor:Record<string,unknown>|unknown[]=root;
    for(let index=0;index<parts.length-1;index+=1){
      const part=parts[index],nextContainer=isArrayIndex(parts[index+1])?[]:{};
      if(Array.isArray(cursor)){
        const position=Number(part);
        if(!cursor[position]||typeof cursor[position]!=="object")cursor[position]=nextContainer;
        cursor=cursor[position] as Record<string,unknown>|unknown[];
      }else{
        if(!cursor[part]||typeof cursor[part]!=="object")cursor[part]=nextContainer;
        cursor=cursor[part] as Record<string,unknown>|unknown[];
      }
    }
    const last=parts[parts.length-1],value=parseScalar(row.value);
    if(Array.isArray(cursor)&&isArrayIndex(last))cursor[Number(last)]=value;else(cursor as Record<string,unknown>)[last]=value;
  }
  return root
}
function parseScalar(value:string):unknown{const trimmed=value.trim();if(trimmed==="null")return null;if(trimmed==="true")return true;if(trimmed==="false")return false;if(trimmed!==""&&Number.isFinite(Number(trimmed)))return Number(trimmed);return value}
function stringValue(value:unknown){return value===null?"null":typeof value==="string"?value:String(value??"")}
function parseJsonStructure(value:unknown){if(typeof value!=="string")return value;try{return JSON.parse(value) as unknown}catch{return undefined}}
function isArrayIndex(value:string|undefined){return value!==undefined&&/^\d+$/.test(value)}
