# 数据交互设计

## 1. 参与方

| 参与方 | 职责 |
| --- | --- |
| 被测系统 | 产生真实 HTTP/WebSocket 流量 |
| Chrome 插件 | 采集、过滤、脱敏、审阅和提交草稿 |
| TestAuto 后端 | 鉴权、权限判断、AI 调用、草稿管理和正式资产保存 |
| AI Service | 接口理解、测试设计、依赖分析和失败诊断 |
| TestAuto 前端 | 管理正式用例、场景、计划、执行和报告 |

## 2. 登录与上下文加载

```mermaid
sequenceDiagram
    participant U as 用户
    participant E as Chrome 插件
    participant B as TestAuto 后端
    U->>E: 输入平台地址、账号和密码
    E->>B: POST /auth/login
    B-->>E: access_token、refresh_token、user
    E->>B: GET /projects
    B-->>E: 可见项目
    U->>E: 选择项目
    E->>B: GET /environment-configs?project_id={id}
    B-->>E: 项目环境
```

所有后续受保护请求携带：

```http
Authorization: Bearer <access_token>
```

## 3. 采集与草稿生成

```mermaid
sequenceDiagram
    participant U as 用户
    participant E as Chrome 插件
    participant T as 被测标签页
    participant B as TestAuto 后端
    U->>E: 开始采集
    E->>T: 通过 CDP 监听 Network
    T-->>E: HTTP/WebSocket 网络事件
    E->>E: 过滤、归并、脱敏
    E->>E: 转换基础用例草稿
    E->>B: 批量上传已脱敏采集记录
    B-->>E: 采集批次和草稿 ID
```

## 4. AI 分析

AI 分析必须通过平台后端调用，插件不直接持有 AI Provider Key。

```mermaid
sequenceDiagram
    participant E as Chrome 插件
    participant B as TestAuto 后端
    participant A as AI Service
    E->>B: 提交已脱敏结构化请求与响应
    B->>B: 权限校验、字段校验、二次脱敏
    B->>A: AI 分析请求
    A-->>B: 用例、断言、提取器和依赖建议
    B->>B: Pydantic Schema 校验
    B-->>E: 可审阅 AI 草稿
```

## 5. 临时执行与失败诊断

```text
用户确认单条草稿
-> 插件调用 execute-unsaved
-> 平台后端执行真实请求并保存临时执行记录
-> 插件展示请求快照、响应快照和断言结果
-> 执行失败时，用户可触发 AI 诊断
-> AI 返回失败分类和修改建议
```

## 6. 正式导入

正式导入必须由平台后端完成权限判断。

```text
选择草稿
-> 校验项目、环境和权限
-> 保存或更新环境变量
-> 创建正式 HTTP/WebSocket 用例
-> 可选：创建场景组合
-> 返回成功、失败和重复项明细
-> 插件更新草稿导入状态
```

## 7. 数据边界

### 插件本地负责

- 原始浏览器网络事件关联。
- 静态资源过滤。
- 第一层敏感信息脱敏。
- 请求结构解析和基础草稿生成。
- 用户审阅过程中的临时修改。

### 后端负责

- 用户身份与项目权限判断。
- 采集批次持久化。
- AI Provider 调用与输出校验。
- 正式用例、变量和场景写入。
- 临时执行与执行记录保存。

### AI 负责

- 接口语义理解。
- 测试场景扩写。
- 稳定断言建议。
- 动态变量和接口依赖建议。
- 失败原因分析。

AI 不负责权限判断、正式资产写入或原始网络数据解析。

