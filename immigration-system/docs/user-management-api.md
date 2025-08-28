# 用户管理系统 API 文档

## 概述

用户管理系统提供完整的 CRUD 操作，支持多种用户角色的管理和权限控制。

## API 端点

### 认证要求

所有用户管理 API 都需要 JWT Token 认证：
```
Authorization: Bearer <jwt_token>
```

### 权限要求

- **查看用户**: `admin`, `manager`
- **创建用户**: `admin`, `manager`  
- **更新用户**: `admin`, `manager`
- **删除用户**: `admin` (仅管理员)
- **查看个人信息**: 所有已认证用户

## 端点详情

### 1. 创建用户
```http
POST /api/users
Authorization: Bearer <admin_or_manager_token>
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "password123",
  "role": "customer|consultant|document_processor|manager|admin",
  "first_name": "John",      // 可选，customer角色时建议提供
  "last_name": "Doe",        // 可选，customer角色时建议提供
  "phone": "+1 514 123 4567" // 可选
}
```

**响应**:
```json
{
  "message": "User created successfully",
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "role": "customer",
    "status": "pending",
    "created_at": "2024-01-01T00:00:00.000Z"
  }
}
```

### 2. 获取所有用户（分页）
```http
GET /api/users?page=1&limit=20&role=customer&status=active&email=search
Authorization: Bearer <admin_or_manager_token>
```

**查询参数**:
- `page`: 页码 (默认: 1)
- `limit`: 每页数量 (默认: 20, 最大: 100)
- `role`: 按角色筛选
- `status`: 按状态筛选
- `email`: 按邮箱搜索（模糊匹配）

**响应**:
```json
{
  "users": [
    {
      "id": "uuid",
      "email": "user@example.com",
      "role": "customer",
      "status": "active",
      "created_at": "2024-01-01T00:00:00.000Z",
      "updated_at": "2024-01-01T00:00:00.000Z",
      "customerProfile": {
        "id": "uuid",
        "first_name": "John",
        "last_name": "Doe",
        "chinese_name": "约翰·多",
        "phone": "+1 514 123 4567",
        "wechat": "johndoe",
        "date_of_birth": "1990-01-01",
        "passport_number": "A12345678",
        "current_address": "123 Main St, Montreal, QC",
        "preferred_language": "zh-CN",
        "source_channel": "wechat"
      }
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 100,
    "totalPages": 5
  }
}
```

### 3. 获取单个用户
```http
GET /api/users/:id
Authorization: Bearer <admin_or_manager_token>
```

**响应**:
```json
{
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "role": "customer",
    "status": "active",
    "created_at": "2024-01-01T00:00:00.000Z",
    "updated_at": "2024-01-01T00:00:00.000Z",
    "customerProfile": {
      // 客户档案信息（如果是customer角色）
    }
  }
}
```

### 4. 更新用户
```http
PUT /api/users/:id
Authorization: Bearer <admin_or_manager_token>
Content-Type: application/json

{
  "email": "newemail@example.com",  // 可选
  "role": "consultant",             // 可选
  "status": "active"                // 可选
}
```

**响应**:
```json
{
  "message": "User updated successfully",
  "user": {
    "id": "uuid",
    "email": "newemail@example.com",
    "role": "consultant",
    "status": "active",
    "updated_at": "2024-01-01T00:00:00.000Z"
  }
}
```

### 5. 删除用户
```http
DELETE /api/users/:id
Authorization: Bearer <admin_token>
```

**响应**:
```json
{
  "message": "User deleted successfully"
}
```

### 6. 获取当前用户信息
```http
GET /api/users/me
Authorization: Bearer <any_valid_token>
```

**响应**:
```json
{
  "user": {
    "id": "uuid",
    "email": "current@example.com",
    "role": "customer",
    "status": "active",
    "customerProfile": {
      // 个人档案信息
    }
  }
}
```

## 错误响应

### 验证错误 (400)
```json
{
  "message": "Validation error",
  "details": [
    "\"email\" must be a valid email"
  ]
}
```

### 未授权 (401)
```json
{
  "message": "Access token required"
}
```

### 权限不足 (403)
```json
{
  "message": "Insufficient permissions"
}
```

### 用户不存在 (404)
```json
{
  "message": "User not found"
}
```

### 邮箱冲突 (409)
```json
{
  "message": "User with this email already exists"
}
```

### 服务器错误 (500)
```json
{
  "message": "Server error",
  "error": "详细错误信息"
}
```

## 用户角色说明

| 角色 | 说明 | 权限 |
|------|------|------|
| `customer` | 客户 | 查看个人信息，上传文档 |
| `consultant` | 顾问 | 管理案件，查看客户信息 |
| `document_processor` | 文档处理员 | 审核文档，处理材料 |
| `manager` | 经理 | 用户管理，案件监督 |
| `admin` | 管理员 | 全部权限 |

## 用户状态说明

| 状态 | 说明 |
|------|------|
| `pending` | 待激活 |
| `active` | 活跃 |
| `inactive` | 已停用 |

## 数据验证规则

### 创建用户验证
- `email`: 必填，有效邮箱格式，唯一
- `password`: 必填，最少8位字符
- `role`: 必填，有效角色值
- `first_name`: 可选，最多100字符
- `last_name`: 可选，最多100字符
- `phone`: 可选，有效电话格式

### 更新用户验证
- `email`: 可选，有效邮箱格式，唯一
- `role`: 可选，有效角色值
- `status`: 可选，有效状态值

### 查询参数验证
- `page`: 整数，最小值1
- `limit`: 整数，范围1-100
- `role`: 有效角色值
- `status`: 有效状态值
- `email`: 字符串（模糊搜索）

## 安全特性

1. **密码加密**: 使用 bcrypt 加密存储
2. **JWT认证**: 安全的令牌验证
3. **角色权限**: 基于角色的访问控制
4. **输入验证**: Joi 数据验证
5. **错误处理**: 安全的错误信息返回
6. **限流保护**: API 请求限流（生产环境）

## 使用示例

### 创建客户
```javascript
const response = await fetch('/api/users', {
  method: 'POST',
  headers: {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    email: 'john@example.com',
    password: 'securePassword123',
    role: 'customer',
    first_name: 'John',
    last_name: 'Doe',
    phone: '+1 514 123 4567'
  })
});
```

### 查询用户列表
```javascript
const response = await fetch('/api/users?role=customer&status=active&page=1&limit=10', {
  headers: {
    'Authorization': `Bearer ${token}`
  }
});
```

### 更新用户状态
```javascript
const response = await fetch(`/api/users/${userId}`, {
  method: 'PUT',
  headers: {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    status: 'active'
  })
});
```