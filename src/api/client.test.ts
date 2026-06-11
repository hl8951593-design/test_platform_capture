import { describe,expect,it } from "vitest";

import type { CaptureScenarioDraft,HttpDraft } from "../types";
import { buildScenarioSteps } from "./client";

describe("buildScenarioSteps",()=>{
  it("converts capture relations into scenario step references",()=>{
    const source:HttpDraft={id:"source",remoteEntryId:11,importedCaseId:101,protocol:"http",fingerprint:"GET:/login",count:1,status:"imported",name:"登录",sourceUrl:"https://example.test/login",method:"GET",path:"/login",headers:{},capturedAt:"2026-06-11T00:00:00Z",queryParams:{},bodyType:"none",body:null,responseHeaders:{},assertions:[],extractors:[]};
    const consumer:HttpDraft={id:"consumer",remoteEntryId:12,importedCaseId:102,protocol:"http",fingerprint:"POST:/orders",count:1,status:"imported",name:"创建订单",sourceUrl:"https://example.test/orders",method:"POST",path:"/orders",headers:{Authorization:"original","X-Trace":"keep"},capturedAt:"2026-06-11T00:00:01Z",queryParams:{},bodyType:"json",body:{name:"test"},responseHeaders:{},assertions:[],extractors:[]};
    const scenario:CaptureScenarioDraft={name:"订单流程",description:"",capture_id:1,warnings:[],steps:[{entry_id:11,name:"登录"},{entry_id:12,name:"创建订单"}],relations:[{producer_entry_id:11,producer_name:"登录",response_path:"body.data.token",consumer_entry_id:12,consumer_name:"创建订单",request_path:"headers.Authorization",variable:"token",replacement:"{{token}}",confidence:.95}]};
    const steps=buildScenarioSteps(scenario,[source,consumer]);
    expect(steps[1].config).toEqual({headers:{Authorization:"{{step_1.body.data.token}}","X-Trace":"keep"}});
  });
});
