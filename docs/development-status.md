# 开发状态

最近更新：2026-06-11

## 已完成

- Manifest V3 扩展构建配置与 Chrome Side Panel 入口。
- 平台登录、Token 刷新、项目和环境上下文。
- 使用 Chrome Debugger/CDP 采集当前标签页 Fetch、XHR 和 HTTP 请求。
- 使用 Chrome Debugger/CDP 采集 WebSocket 握手、发送消息和接收消息。
- 请求响应关联、响应 Body 获取、耗时记录和采集状态持久化。
- 静态资源、OPTIONS、平台自身接口过滤。
- Headers、Query、JSON、表单、响应内容的敏感字段脱敏。
- HTTP 请求转换为平台用例草稿。
- 根据请求方法、路径、Query Key 和 Body 结构进行指纹去重。
- 草稿列表、搜索、审阅状态、详情审阅、名称和路径修改。
- 调用现有后端完成未保存用例调试、正式用例导入。
- 调用现有 AI 接口生成用例，并支持审阅后应用回当前草稿。
- HTTP/WebSocket 抓包草稿在插件本地实时保存，停止采集后幂等同步到后端采集批次。
- AI 生成优先使用结构化采集草稿接口，临时调试和正式导入复用平台已有接口。
- HTTP 草稿按查询参数、请求头、请求体、断言、提取器、响应头和响应体组织结构化 Tab。
- WebSocket 草稿按连接设置、握手请求头、发送消息、断言、提取器、握手响应头和接收消息组织结构化 Tab。
- 请求头、响应头、JSON/表单 Body、响应示例、断言和提取器使用字段表格或规则卡片展示，不直接暴露 JSON 配置。
- 采集响应头并随草稿同步至后端采集批次。
- 批量导入已审阅通过的草稿。
- 草稿多选、批量 AI 生成与逐条建议审阅。
- 接口生产者/消费者关系分析与场景草稿建议。
- 全部步骤导入后，从场景草稿创建平台正式场景。
- 创建正式场景时，将确认的依赖关系转换为 `{{step_N.response.path}}` 跨步骤引用。
- 单元测试、生产构建和依赖安全审计。
- Side Panel 登录页、工作区、批量栏、详情编辑器和 AI 审阅层已对齐测试平台前端按钮、配色、面板与选中态规范。

## 当前验证结果

```text
npm test       9 tests passed
npm run build  passed
npm audit      0 vulnerabilities
backend service integration  passed
390px Side Panel visual QA  passed
```

构建产物位于 `dist/`，可以通过 Chrome 的“加载已解压的扩展程序”加载。

## 待完成

- 在真实 Chrome 扩展环境完成端到端采集联调。
- 插件图标、发布打包和 Chrome Web Store 配置。
