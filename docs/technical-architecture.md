# 技术架构

## 1. 技术选型

| 分类 | 建议技术 |
| --- | --- |
| 插件规范 | Chrome Extension Manifest V3 |
| 主界面 | Chrome Side Panel |
| 前端框架 | React + TypeScript + Vite |
| 后台能力 | Extension Service Worker |
| 网络采集 | Chrome Debugger API + Chrome DevTools Protocol |
| 本地存储 | `chrome.storage.local`、必要时 IndexedDB |
| 平台通信 | HTTPS REST API |
| 测试 | Vitest、Testing Library、Playwright |

选择 Side Panel 是因为接口列表、请求详情、AI 建议和审阅操作需要持续可见的工作空间，小型 Popup
无法承载完整工作流。

## 2. 总体架构

```mermaid
flowchart TB
    UI["Side Panel UI"] <--> SW["Background Service Worker"]
    SW <--> CDP["Chrome Debugger / CDP"]
    CDP <--> TARGET["被测系统标签页"]
    SW <--> STORE["Chrome Storage / IndexedDB"]
    SW <--> API["TestAuto 后端 API"]
    API <--> AI["平台 AI Service"]
    API <--> DB["平台数据库"]
```

## 3. 插件模块

| 模块 | 职责 |
| --- | --- |
| Auth Client | 登录、刷新 Token、清理失效登录态 |
| Project Context | 加载并保存当前项目、环境和权限 |
| Capture Controller | 开始、停止和恢复采集会话 |
| CDP Adapter | 监听请求、响应和 WebSocket 消息事件 |
| Request Normalizer | 解析 URL、Query、Headers、Body 和响应 |
| Filter Engine | 过滤静态资源、预检请求和忽略规则 |
| Redaction Engine | 脱敏 Cookie、Token、密码和隐私字段 |
| Fingerprint Engine | 计算接口指纹并归并重复请求 |
| Draft Mapper | 转换为平台 HTTP/WebSocket 用例草稿 |
| AI Client | 调用接口分析、用例生成、依赖分析和失败诊断 |
| Review Workspace | 展示、修改、选择和批量审阅草稿 |
| Import Client | 临时执行并导入正式用例、变量和场景 |

## 4. 网络采集设计

### 4.1 使用 Chrome Debugger API

Service Worker 在用户点击“开始采集”后附加到当前标签页，并启用 CDP Network Domain。

主要监听事件：

| CDP 事件 | 用途 |
| --- | --- |
| `Network.requestWillBeSent` | 获取请求方法、URL、Headers 和请求体 |
| `Network.responseReceived` | 获取响应状态、Headers 和资源类型 |
| `Network.loadingFinished` | 计算耗时并获取响应 Body |
| `Network.loadingFailed` | 记录网络错误 |
| `Network.webSocketCreated` | 获取 WebSocket 连接 |
| `Network.webSocketFrameSent` | 获取发送消息 |
| `Network.webSocketFrameReceived` | 获取接收消息 |

### 4.2 生命周期

```text
用户开始采集
-> 附加当前标签页
-> 启用 Network Domain
-> 接收并归并网络事件
-> 用户停止采集或标签页关闭
-> 停止监听并解除附加
```

插件与 DevTools 同时附加目标可能发生冲突，UI 必须显示明确错误并允许重试。

## 5. HTTP 请求标准化

标准化过程：

1. 解析完整 URL，分离 Origin、Path 和 Query。
2. 对比当前环境 `base_url`。
3. Origin 匹配时保存相对 `path`，不匹配时保留完整 URL。
4. 根据 `Content-Type` 推断平台 `body_type`。
5. 清理浏览器自动生成且不适合复用的 Headers。
6. 对响应 Body 设置大小限制。
7. 生成接口指纹并归并重复请求。

建议默认移除或忽略：

```text
Host
Content-Length
Connection
Accept-Encoding
Sec-CH-UA-*
Sec-Fetch-*
User-Agent
```

## 6. 接口指纹

推荐指纹输入：

```text
protocol
+ method
+ normalized path
+ sorted query key set
+ body structure signature
```

例如：

```text
GET /api/users/100
GET /api/users/101
```

AI 可建议归并为 `/api/users/{{user_id}}`，但参数化结果必须人工确认。

## 7. 本地数据存储

| 数据 | 存储方式 | 保留策略 |
| --- | --- | --- |
| 平台地址、筛选规则 | `chrome.storage.local` | 持续保存 |
| Access/Refresh Token | `chrome.storage.local` | 登出或失效时清除 |
| 当前项目与环境 | `chrome.storage.local` | 持续保存 |
| 采集中的临时事件 | Service Worker 内存 + IndexedDB | 采集结束后整理 |
| 未同步草稿 | IndexedDB | 用户删除或成功同步后清除 |
| 完整敏感响应 | 不长期保存 | 默认仅在内存中短暂存在 |

## 8. 推荐项目结构

后续编码阶段建议使用：

```text
test_platform_chrome_extension/
├── docs/
├── public/
├── src/
│   ├── background/
│   ├── sidepanel/
│   ├── api/
│   ├── capture/
│   ├── normalization/
│   ├── security/
│   ├── storage/
│   ├── types/
│   └── test/
├── manifest.json
├── package.json
└── vite.config.ts
```

当前阶段不创建这些代码文件，待方案确认后再初始化工程。

