import { cleanup,fireEvent,render,screen,waitFor } from "@testing-library/react";
import { afterEach,beforeEach,describe,expect,it,vi } from "vitest";

import type { CaptureState } from "../types";
import { App } from "./App";

const capture:CaptureState={active:false,captureId:9,drafts:[
  {id:"one",remoteEntryId:101,protocol:"http",fingerprint:"GET:/orders",count:1,status:"approved",name:"查询订单",sourceUrl:"https://example.test/orders",method:"GET",path:"/orders",headers:{Accept:"application/json"},capturedAt:"2026-06-11T00:00:00Z",queryParams:{page:"1"},bodyType:"none",body:null,responseStatus:200,responseHeaders:{"content-type":"application/json"},responseBody:{},durationMs:20,assertions:[],extractors:[]},
  {id:"two",remoteEntryId:102,protocol:"http",fingerprint:"POST:/orders",count:1,status:"captured",name:"创建订单",sourceUrl:"https://example.test/orders",method:"POST",path:"/orders",headers:{},capturedAt:"2026-06-11T00:00:01Z",queryParams:{},bodyType:"json",body:{name:"test"},responseStatus:201,responseHeaders:{},responseBody:{},durationMs:30,assertions:[],extractors:[]},
]};

vi.mock("../storage",()=>({
  sessionStorage:{get:vi.fn(async()=>({apiBaseUrl:"http://127.0.0.1:8000/api/v1",accessToken:"token",refreshToken:"refresh",tokenType:"bearer",user:{id:1,username:"tester",account:"tester"}})),set:vi.fn()},
  contextStorage:{get:vi.fn(async()=>({projectId:1,environmentId:2,hostFilters:["api.example.test"]})),set:vi.fn()},
}));
vi.mock("../api/client",()=>({
  listProjects:vi.fn(async()=>[{id:1,name:"测试项目"}]),
  listEnvironments:vi.fn(async()=>[{id:2,name:"测试环境",baseUrl:"https://example.test",isDefault:true}]),
  login:vi.fn(),createBrowserCapture:vi.fn(),executeDraft:vi.fn(),finishBrowserCapture:vi.fn(),generateAiCases:vi.fn(),
  analyzeInterface:vi.fn(async()=>({summary:{name:"查询订单列表",purpose:"分页查询订单",business_domain:"订单",operation_type:"query",confidence:.92},request:{fields:[{path:"query.page",type:"integer",meaning:"页码",required:false,constraints:["最小值 1"]}]},response:{fields:[{path:"body.data",type:"array",meaning:"订单列表"}]},test_points:[{category:"boundary",title:"页码边界",description:"验证最小页码",priority:"high",expected_result:"返回第一页"}],risks:[],automation:{assertions:["状态码为 200"],extractors:[],dependencies:[],data_setup:[],cleanup:[]},warnings:[]})),
  generateBatchAiCases:vi.fn(),generateCaptureScenario:vi.fn(),importDraft:vi.fn(),syncBrowserCapture:vi.fn(),
  updateBrowserCaptureEntry:vi.fn(),createScenarioFromCapture:vi.fn(),
  diagnoseExecution:vi.fn(),
}));

describe("App batch selection",()=>{
  afterEach(cleanup);
  beforeEach(()=>{
    vi.stubGlobal("chrome",{runtime:{sendMessage:vi.fn(async()=>({ok:true,data:capture})),onMessage:{addListener:vi.fn(),removeListener:vi.fn()}}});
  });

  it("shows batch actions after selecting drafts",async()=>{
    render(<App/>);
    const first=await screen.findByRole("checkbox",{name:"选择 查询订单"});
    const second=screen.getByRole("checkbox",{name:"选择 创建订单"});
    fireEvent.click(first);
    fireEvent.click(second);
    await waitFor(()=>expect(screen.getByText("已选择 2 条")).toBeInTheDocument());
    expect(screen.getByRole("button",{name:"批量 AI"})).toBeInTheDocument();
    expect(screen.getByRole("button",{name:"场景建议"})).toBeInTheDocument();
    expect(screen.getByRole("button",{name:"导入"})).toBeInTheDocument();
  });

  it("shows captured request and response data as structured tabs",async()=>{
    render(<App/>);
    fireEvent.click(await screen.findByRole("button",{name:"GET 查询订单 /orders 已审阅 200 20ms"}));
    expect(screen.queryByText("请求配置与规则")).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("字段名称")).toHaveValue("page");
    fireEvent.click(screen.getByRole("button",{name:"响应头 1"}));
    expect(screen.getByText("content-type")).toBeInTheDocument();
    expect(screen.getByText("application/json")).toBeInTheDocument();
  });

  it("restores the configured host filter",async()=>{
    render(<App/>);
    expect(await screen.findByPlaceholderText("api.example.com, *.service.example.com")).toHaveValue("api.example.test");
  });

  it("opens structured AI interface analysis from the draft detail",async()=>{
    render(<App/>);
    fireEvent.click(await screen.findByRole("button",{name:"GET 查询订单 /orders 已审阅 200 20ms"}));
    fireEvent.click(screen.getByRole("button",{name:"AI 分析"}));
    expect(await screen.findByText("分页查询订单")).toBeInTheDocument();
    expect(screen.getByText("页码边界")).toBeInTheDocument();
    expect(screen.getByText("请求数据结构")).toBeInTheDocument();
    expect(screen.getByText("推荐断言")).toBeInTheDocument();
  });

  it("shows interface classifications and explicit scenario recording controls",async()=>{
    render(<App/>);
    expect(await screen.findByText("查询 · orders")).toBeInTheDocument();
    expect(screen.getByText("主动录制业务场景并识别接口依赖")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"进入场景录制"}));
    expect(screen.getByRole("heading",{name:"场景录制"})).toBeInTheDocument();
    expect(screen.getByRole("button",{name:"开始录制"})).toBeDisabled();
    expect(screen.getByText("已录制步骤")).toBeInTheDocument();
    expect(screen.getByText("场景接口依赖")).toBeInTheDocument();
  });
});
