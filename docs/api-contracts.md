# 接口契约

基础路径沿用平台配置，开发环境默认为：

```text
http://127.0.0.1:8000/api/v1
```

成功响应沿用平台统一结构：

```json
{
  "code": 0,
  "message": "success",
  "data": {}
}
```

## 1. 可直接复用的现有接口

| 功能 | 方法与路径 |
| --- | --- |
| 登录 | `POST /auth/login` |
| 刷新 Token | `POST /auth/refresh` |
| 查询项目 | `GET /projects` |
| 查询环境 | `GET /environment-configs?project_id={id}` |
| 查询环境变量 | `GET /environment-configs/{environment_id}/variables?project_id={id}` |
| 保存环境变量 | `POST /environment-configs/{environment_id}/variables?project_id={id}` |
| 临时执行 HTTP 用例 | `POST /test-cases/execute-unsaved?project_id={id}` |
| 创建 HTTP 用例 | `POST /test-cases?project_id={id}` |
| 临时执行 WebSocket 用例 | `POST /websocket-test-cases/execute-unsaved?project_id={id}` |
| 创建 WebSocket 用例 | `POST /websocket-test-cases?project_id={id}` |
| AI 生成 HTTP 用例 | `POST /ai/test-cases/generate?project_id={id}&environment_id={id}` |
| AI 生成 WebSocket 用例 | `POST /ai/websocket-test-cases/generate?project_id={id}&environment_id={id}` |

## 2. 已实现：采集批次接口

### 创建采集批次

```http
POST /browser-captures?project_id={id}
```

```json
{
  "project_id": 1,
  "environment_id": 2,
  "name": "订单创建流程采集",
  "source_url": "https://test.example.com/orders"
}
```

### 批量上传采集记录

```http
POST /browser-captures/{capture_id}/entries/batch?project_id={id}
```

```json
{
  "entries": [
    {
      "client_entry_id": "uuid",
      "protocol": "http",
      "method": "POST",
      "url": "https://test.example.com/api/orders",
      "request_headers": {
        "Authorization": "Bearer {{access_token}}"
      },
      "request_body_type": "json",
      "request_body": {
        "product_id": 1001
      },
      "response_status": 200,
      "response_headers": {
        "content-type": "application/json"
      },
      "response_body": {
        "code": 0,
        "data": {
          "order_id": "{{redacted_dynamic_value}}"
        }
      },
      "duration_ms": 128,
      "fingerprint": "sha256-value",
      "captured_at": "2026-06-11T10:00:00+08:00"
    }
  ]
}
```

### 查询采集记录

```http
GET /browser-captures/{capture_id}/entries
```

支持按状态、协议、方法、域名和关键词筛选。

### 更新草稿

```http
PUT /browser-captures/{capture_id}/entries/{entry_id}
```

用于保存用户审阅后的名称、请求配置、断言、提取器和状态。

### 导入正式资产

```http
POST /browser-captures/{capture_id}/import
```

```json
{
  "entry_ids": [11, 12, 13],
  "environment_id": 2,
  "create_environment_variables": true,
  "create_scenario": true,
  "scenario_draft_id": 8
}
```

响应需要逐条返回成功、失败和重复项。

## 3. 结构化 AI 接口

### 已实现：根据单条采集草稿生成用例

```http
POST /ai/browser-captures/{capture_id}/entries/{entry_id}/generate-cases
```

返回可审阅的 HTTP 或 WebSocket 用例建议，并将 AI 结果保存到采集草稿。

### 已实现：批量生成用例

```http
POST /ai/browser-captures/{capture_id}/generate-cases
```

```json
{
  "entry_ids": [11],
  "generate_count": 5,
  "case_types": ["positive", "negative", "boundary", "permission"],
  "include_assertions": true,
  "include_extractors": true
}
```

### 已实现：分析接口依赖

```http
POST /ai/browser-captures/{capture_id}/analyze-relations
```

返回变量生产者、消费者和替换建议。

### 已实现：生成场景草稿

```http
POST /ai/browser-captures/{capture_id}/generate-scenario
```

### 后续规划：执行失败诊断

```http
POST /ai/executions/diagnose
```

## 4. 权限建议

新增项目权限：

| 权限 | 说明 |
| --- | --- |
| `capture:view` | 查看项目采集批次和草稿 |
| `capture:manage` | 创建、修改和删除采集数据 |
| `capture:import` | 将采集草稿导入正式资产 |
| `ai:analyze` | 使用采集分析、场景生成和失败诊断能力 |

导入正式用例时仍需校验 `case:manage`，临时执行时仍需校验 `test:execute`。

## 5. 草稿状态

```text
captured
analyzing
review_required
approved
imported
ignored
failed
```
