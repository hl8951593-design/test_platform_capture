# AI 能力设计

## 1. AI 总体原则

- AI 是插件核心能力，不是附加功能。
- AI 只处理脱敏后的数据。
- AI 输出必须经过结构化 Schema 校验。
- AI 输出均为草稿，必须人工确认。
- 准确的数据解析由确定性代码完成，不能依赖 AI 猜测。

## 2. 单接口语义分析

输入：

- 请求方法、URL、Headers、Query 和 Body。
- 响应状态、Headers 和 Body。
- 当前项目和环境信息。

输出：

- 推荐接口名称和分类。
- 接口用途摘要。
- 敏感字段和动态字段。
- 推荐断言。
- 推荐提取器。
- 风险点和测试建议。

示例输出：

```json
{
  "suggested_name": "创建订单",
  "category": "订单管理",
  "summary": "创建新订单并返回订单编号",
  "sensitive_fields": ["headers.Authorization"],
  "dynamic_fields": ["body.user_id"],
  "recommended_assertions": [
    {"type": "status_code", "expected": 200},
    {"type": "json_equals", "path": "code", "expected": 0}
  ],
  "recommended_extractors": [
    {"name": "order_id", "path": "data.order_id"}
  ]
}
```

## 3. 测试用例生成

用户可以选择生成范围：

| 类型 | 示例 |
| --- | --- |
| 正常用例 | 合法参数创建成功 |
| 必填校验 | 缺少用户名、订单 ID 等 |
| 类型错误 | 数字字段传字符串 |
| 边界值 | 0、负数、最大长度、超长字符串 |
| 权限场景 | 未登录、Token 失效、权限不足 |
| 业务异常 | 数据不存在、状态不允许操作 |
| 幂等场景 | 重复提交、重复删除 |

生成结果必须符合平台 `TestCaseCreateRequest` 或 `WebSocketTestCaseCreateRequest`。

## 4. 智能断言

AI 应推荐稳定、具有业务意义的断言：

- HTTP 状态码。
- 标准业务 Code。
- 稳定状态字段。
- 错误响应中的业务错误码。

AI 不应默认对以下字段创建固定值断言：

- 随机 ID。
- 时间戳和当前时间。
- Token。
- Trace ID。
- 动态金额或库存。
- 请求间可能变化的集合顺序。

## 5. 动态变量与接口依赖

AI 分析同一采集批次中的响应字段与后续请求值，识别依赖关系：

插件同时提供本地确定性依赖识别：按真实录制顺序比较前序响应字段和后续请求头、查询参数、路径及请求体。该能力无需调用 AI，用于即时展示高置信度关系；复杂语义依赖再交给后端 AI 补充。

```text
登录响应 data.access_token
-> 后续请求 Authorization

创建订单响应 data.order_id
-> 查询订单路径 /orders/{order_id}
-> 删除订单路径 /orders/{order_id}
```

建议结果：

```json
{
  "producer_entry_id": "entry-login",
  "extractor": {
    "name": "access_token",
    "path": "data.access_token"
  },
  "consumers": [
    {
      "entry_id": "entry-create-order",
      "target": "headers.Authorization",
      "replacement": "Bearer {{access_token}}"
    }
  ]
}
```

## 6. 场景草稿生成

场景生成参考：

- 请求发生时间。
- 页面操作顺序。
- 变量生产与消费关系。
- HTTP/WebSocket 类型。
- 重复请求和无业务价值请求。

场景录制必须由用户主动开始。普通接口采集只生成分类后的接口草稿；用户进入场景录制页并点击开始后，插件才保留真实调用事件。录制时间线支持修改步骤名称、删除步骤和清空场景，接口依赖只根据当前保留的场景步骤识别。

AI 输出平台场景草稿，包括：

- 场景名称与标签。
- 步骤顺序。
- 引用用例。
- 条件和等待建议。
- 变量提取与使用关系。
- 失败停止或继续策略建议。

## 7. 执行失败诊断

诊断输入：

- 请求快照。
- 响应快照。
- 断言结果。
- 环境信息。
- 用例配置。

诊断分类：

```text
network
authentication
permission
environment_variable
test_data
assertion
service_error
unknown
```

返回内容：

- 失败摘要。
- 证据。
- 建议修改。
- 是否建议重新执行。
- 是否建议修改断言、变量或请求。

## 8. 复用现有 AI 接口

MVP 可以复用：

| 能力 | 接口 |
| --- | --- |
| HTTP 用例生成 | `POST /ai/test-cases/generate` |
| HTTP 用例扩写 | `POST /ai/test-cases/{id}/expand` |
| WebSocket 用例生成 | `POST /ai/websocket-test-cases/generate` |
| WebSocket 用例扩写 | `POST /ai/websocket-test-cases/{id}/expand` |

插件将采集内容整理为脱敏文本，传入现有 `interface_text` 字段。

## 9. 建议新增 AI 接口

为减少文本拼接并提升结果稳定性，建议增加结构化接口：

```text
POST /ai/browser-captures/analyze
POST /ai/browser-captures/{capture_id}/generate-cases
POST /ai/browser-captures/{capture_id}/analyze-relations
POST /ai/browser-captures/{capture_id}/generate-scenario
POST /ai/executions/diagnose
```
