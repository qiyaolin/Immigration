# API 文档

本文档描述了移民服务系统的API接口规范和响应格式。

## 通用响应格式

所有API响应均遵循标准化格式：

**成功响应:**
```json
{
  "success": true,
  "message": "操作成功",
  "data": { ... }  // 或其他数据字段
}
```

**错误响应:**
```json
{
  "success": false,
  "error": "错误描述信息"
}
```

## 认证接口

### POST /api/auth/login
用户登录

**请求体:**
```json
{
  "email": "user@example.com",
  "password": "password123"
}
```

**响应:**
```json
{
  "token": "jwt_token_here",
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "role": "customer",
    "status": "active"
  }
}
```

### POST /api/auth/register
用户注册

**请求体:**
```json
{
  "email": "user@example.com",
  "password": "password123",
  "role": "customer"
}
```

**响应:**
```json
{
  "message": "User created successfully",
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "role": "customer",
    "status": "pending"
  }
}
```

### GET /api/auth/validate
验证令牌有效性

**Headers:**
```
Authorization: Bearer <jwt_token>
```

**响应:**
```json
{
  "valid": true,
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "role": "customer",
    "status": "active"
  }
}
```

## 案件管理接口

### POST /api/v1/cases
创建新案件

**Headers:**
```
Authorization: Bearer <jwt_token>
```

**请求体:**
```json
{
  "customer_id": "uuid",
  "case_type": "study_permit",
  "assigned_consultant": "uuid",
  "assigned_processor": "uuid",
  "priority": "normal",
  "deadline": "2024-12-31",
  "notes": "案件备注"
}
```

**响应:**
```json
{
  "success": true,
  "message": "案件创建成功",
  "case": {
    "id": "uuid",
    "case_number": "SP2024001234",
    "customer_id": "uuid",
    "case_type": "study_permit",
    "status": "consultation",
    "priority": "normal",
    "created_at": "2024-01-01T00:00:00Z",
    "updated_at": "2024-01-01T00:00:00Z"
  }
}
```

### GET /api/v1/cases
获取案件列表（支持分页和筛选）

**查询参数:**
- `page` (number): 页码，默认1
- `limit` (number): 每页数量，默认20
- `status` (string): 案件状态筛选
- `case_type` (string): 案件类型筛选
- `priority` (string): 优先级筛选
- `assigned_consultant` (string): 顾问ID筛选
- `assigned_processor` (string): 处理员ID筛选

**响应:**
```json
{
  "success": true,
  "cases": [
    {
      "id": "uuid",
      "case_number": "SP2024001234",
      "status": "consultation",
      "case_type": "study_permit",
      "priority": "normal",
      "created_at": "2024-01-01T00:00:00Z"
    }
  ],
  "total": 100,
  "page": 1,
  "limit": 20,
  "total_pages": 5
}
```

### GET /api/v1/cases/:id
获取案件详情

**响应:**
```json
{
  "success": true,
  "case": {
    "id": "uuid",
    "case_number": "SP2024001234",
    "customer_id": "uuid",
    "case_type": "study_permit",
    "status": "consultation",
    "priority": "normal",
    "deadline": "2024-12-31T00:00:00Z",
    "notes": "案件备注",
    "created_at": "2024-01-01T00:00:00Z",
    "updated_at": "2024-01-01T00:00:00Z",
    "customer": {
      "id": "uuid",
      "email": "customer@example.com",
      "first_name": "John",
      "last_name": "Doe"
    },
    "consultant": {
      "id": "uuid", 
      "email": "consultant@example.com",
      "first_name": "Jane",
      "last_name": "Smith"
    }
  }
}
```

### PUT /api/v1/cases/:id
更新案件信息

**请求体:**
```json
{
  "case_type": "work_permit",
  "assigned_consultant": "uuid",
  "assigned_processor": "uuid",
  "priority": "high",
  "deadline": "2024-12-31",
  "notes": "更新的备注"
}
```

**响应:**
```json
{
  "success": true,
  "message": "案件更新成功",
  "case": { /* 更新后的案件对象 */ }
}
```

### PUT /api/v1/cases/:id/status
更新案件状态

**请求体:**
```json
{
  "status": "document_preparation",
  "reason": "状态变更原因"
}
```

**响应:**
```json
{
  "success": true,
  "message": "案件状态更新成功",
  "case": { /* 更新后的案件对象 */ }
}
```

### PUT /api/v1/cases/:id/assign-consultant
分配案件顾问

**请求体:**
```json
{
  "consultant_id": "uuid"
}
```

**响应:**
```json
{
  "success": true,
  "message": "顾问分配成功",
  "case": { /* 更新后的案件对象 */ }
}
```

### PUT /api/v1/cases/:id/assign-processor
分配案件处理员

**请求体:**
```json
{
  "processor_id": "uuid"
}
```

**响应:**
```json
{
  "success": true,
  "message": "处理员分配成功",
  "case": { /* 更新后的案件对象 */ }
}
```

### GET /api/v1/cases/:id/timeline
获取案件时间线

**响应:**
```json
{
  "success": true,
  "timeline": [
    {
      "id": "event_uuid",
      "type": "case_created",
      "title": "案件创建",
      "description": "学习许可案件已创建",
      "timestamp": "2024-01-01T00:00:00Z",
      "user": "consultant@example.com",
      "metadata": {
        "case_type": "study_permit",
        "case_number": "SP2024001234"
      }
    }
  ],
  "case_id": "uuid",
  "case_number": "SP2024001234"
}
```

### GET /api/v1/cases/stats
获取案件统计信息

**响应:**
```json
{
  "success": true,
  "stats": {
    "total": 150,
    "by_status": {
      "consultation": 20,
      "document_preparation": 30,
      "submitted": 40,
      "processing": 35,
      "approved": 20,
      "rejected": 3,
      "closed": 2
    },
    "by_type": {
      "study_permit": 60,
      "work_permit": 40,
      "pr_skilled": 30,
      "pr_experience": 15,
      "pr_family": 3,
      "citizenship": 2
    },
    "by_priority": {
      "low": 30,
      "normal": 80,
      "high": 30,
      "urgent": 10
    },
    "overdue_count": 8,
    "completed_this_month": 15,
    "avg_processing_time": 45.5
  }
}
```

### GET /api/v1/cases/my
获取当前用户相关的案件

**查询参数:** 同 `/api/v1/cases` 接口

**响应:** 同 `/api/v1/cases` 接口

### PUT /api/v1/cases/batch/status
批量更新案件状态

**请求体:**
```json
{
  "case_ids": ["uuid1", "uuid2", "uuid3"],
  "status": "document_preparation"
}
```

**响应:**
```json
{
  "success": true,
  "message": "批量更新完成",
  "results": [
    { "id": "uuid1", "success": true, "case": { /* 案件对象 */ } },
    { "id": "uuid2", "success": false, "error": "案件不存在" },
    { "id": "uuid3", "success": true, "case": { /* 案件对象 */ } }
  ]
}
```

### GET /api/v1/cases/export
导出案件数据

**查询参数:** 支持与 `/api/v1/cases` 相同的筛选参数

**响应:** CSV文件下载

### DELETE /api/v1/cases/:id
删除案件

**响应:**
```json
{
  "success": true,
  "message": "案件删除成功"
}
```

## 错误码

- 200: 成功
- 400: 请求参数错误
- 401: 未授权
- 403: 权限不足
- 404: 资源不存在
- 500: 服务器错误

## 权限控制

### 角色权限矩阵

| 功能 | admin | manager | consultant | document_processor | customer |
|------|-------|---------|------------|-------------------|----------|
| 案件管理 | ✅ | ✅ | ✅ | ❌ | 查看 |
| 用户管理 | ✅ | 查看 | 查看 | ❌ | ❌ |
| 文档管理 | ✅ | ✅ | 上传 | ✅ | 上传 |
| 系统配置 | ✅ | ❌ | ❌ | ❌ | ❌ |