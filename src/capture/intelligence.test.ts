import { describe,expect,it } from "vitest";

import type { HttpDraft,ScenarioEvent } from "../types";
import { classifyDraft,detectDependencies,orderedScenarioDrafts } from "./intelligence";

const login:HttpDraft={id:"login",protocol:"http",fingerprint:"login",count:1,status:"captured",name:"用户登录",sourceUrl:"https://example.test/api/login",method:"POST",path:"/api/login",headers:{},capturedAt:"2026-06-11T00:00:00Z",queryParams:{},bodyType:"json",body:{account:"tester"},responseStatus:200,responseHeaders:{},responseBody:{data:{user_id:"user-12345"}},assertions:[],extractors:[]};
const orders:HttpDraft={id:"orders",protocol:"http",fingerprint:"orders",count:1,status:"captured",name:"查询用户订单",sourceUrl:"https://example.test/api/orders?user_id=user-12345",method:"GET",path:"/api/orders",headers:{},capturedAt:"2026-06-11T00:00:01Z",queryParams:{user_id:"user-12345"},bodyType:"none",body:null,responseStatus:200,responseHeaders:{},responseBody:{data:[]},assertions:[],extractors:[]};

describe("capture intelligence",()=>{
  it("classifies interfaces by semantics and method",()=>{
    expect(classifyDraft(login)).toMatchObject({category:"auth",categoryLabel:"认证",domain:"login"});
    expect(classifyDraft(orders)).toMatchObject({category:"query",categoryLabel:"查询",domain:"orders"});
  });

  it("detects response values consumed by later requests",()=>{
    const relations=detectDependencies([orders,login]);
    expect(relations).toEqual([expect.objectContaining({producerDraftId:"login",consumerDraftId:"orders",producerPath:"response.body.data.user_id",consumerPath:"query.user_id",variable:"user_id"})]);
  });

  it("keeps repeated calls in the recorded scenario order",()=>{
    const events:ScenarioEvent[]=[{id:"1",draftId:"login",occurredAt:"2026-06-11T00:00:00Z"},{id:"2",draftId:"orders",occurredAt:"2026-06-11T00:00:01Z"},{id:"3",draftId:"orders",occurredAt:"2026-06-11T00:00:02Z"}];
    expect(orderedScenarioDrafts([orders,login],events).map(item=>item.draft.id)).toEqual(["login","orders","orders"]);
  });

  it("detects a dependency when the consumer repeats after the producer",()=>{
    const events:ScenarioEvent[]=[{id:"1",draftId:"orders",occurredAt:"2026-06-11T00:00:00Z"},{id:"2",draftId:"login",occurredAt:"2026-06-11T00:00:01Z"},{id:"3",draftId:"orders",occurredAt:"2026-06-11T00:00:02Z"}];
    expect(detectDependencies([orders,login],events)).toHaveLength(1);
  });
});
