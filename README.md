# TestAuto Chrome Extension

TestAuto Chrome Extension 是自动化测试平台的浏览器侧 AI 测试设计助手。

插件用于在测试人员操作被测系统时采集真实 HTTP/WebSocket 流量，对数据进行过滤、去重和脱敏，
再通过 AI 分析接口语义、生成测试用例、推荐断言、识别接口依赖并生成场景草稿。所有 AI 结果都必须
经过人工审阅后，才能导入自动化测试平台。

当前已完成可联调 MVP：平台登录、项目与环境选择、自动跟随活动标签页的 HTTP/WebSocket 采集、Host 白名单过滤、脱敏、
结构去重、接口智能分类、用户显式场景录制、场景内接口依赖识别、草稿审阅、AI 接口语义与测试点分析、临时执行、批量 AI 用例生成、场景草稿、批量导入和后端采集批次同步。

## 开发与加载

安装依赖并构建：

```bash
npm install
npm test
npm run build
```

在 Chrome 中加载：

1. 打开 `chrome://extensions`。
2. 开启“开发者模式”。
3. 点击“加载已解压的扩展程序”。
4. 选择本项目下的 `dist` 目录。
5. 点击工具栏中的 TestAuto AI Capture 图标打开 Side Panel。

开发预览仅用于检查 Side Panel 界面，不具备 Chrome Debugger 采集能力：

```bash
npm run dev
```

访问 `http://127.0.0.1:5174/sidepanel.html`。

## 当前代码结构

| 路径 | 职责 |
| --- | --- |
| `public/manifest.json` | Manifest V3 权限与入口 |
| `src/background/` | CDP 网络采集和采集状态管理 |
| `src/capture/` | 请求过滤、脱敏、转换和指纹去重 |
| `src/api/` | TestAuto 登录、项目环境、AI、调试和导入接口 |
| `src/sidepanel/` | Side Panel 登录、采集、审阅与操作界面 |
| `src/storage/` | Chrome Storage 与开发预览存储适配 |

## 核心链路

```text
采集真实请求
-> 本地过滤、去重、脱敏
-> AI 分析接口语义与依赖
-> 生成用例、断言、变量和场景草稿
-> 人工审阅
-> 临时执行与 AI 失败诊断
-> 导入自动化测试平台
```

## 文档目录

| 文档 | 说明 |
| --- | --- |
| [总体方案](docs/solution-overview.md) | 产品定位、功能范围、角色和业务流程 |
| [技术架构](docs/technical-architecture.md) | Chrome 插件架构、模块职责和关键技术选择 |
| [数据交互](docs/data-interaction.md) | 插件、平台后端、被测系统和 AI 之间的数据流 |
| [AI 能力设计](docs/ai-capabilities.md) | AI 用例生成、断言推荐、依赖分析和失败诊断 |
| [接口契约](docs/api-contracts.md) | 可复用接口、建议新增接口和请求响应结构 |
| [安全设计](docs/security-and-privacy.md) | 权限、脱敏、数据保留和风险控制 |
| [实施计划](docs/implementation-roadmap.md) | 分阶段开发范围、验收标准和风险 |
| [开发状态](docs/development-status.md) | 当前已完成能力、验证结果与待办 |
| [视觉对齐](docs/visual-alignment.md) | 与测试平台前端统一的按钮、配色、面板和 Side Panel 响应式规范 |

## 关联项目

- 前端平台：`../test_platform_front`
- 后端平台：`../test_platform_backend`
# test_platform_capture
