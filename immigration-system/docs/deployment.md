# 部署指南

## 环境架构

### 开发环境
- Windows本地开发
- Docker Compose服务
- 热重载开发服务器

### 测试环境
- Docker容器化环境
- 完整的生产环境模拟
- 自动化测试流水线

### 生产环境
- Google Cloud Platform
- Cloud Run无服务器部署
- 托管数据库和缓存服务

## 部署流程

### 本地开发部署
```bash
# 启动开发环境
./scripts/setup-dev.sh

# 启动开发服务器
cd backend && npm run dev
cd frontend && npm run dev
```

### 测试环境部署
```bash
# 构建并启动测试环境
./scripts/setup-test.sh

# 访问测试环境
# http://localhost:8080
```

### 生产环境部署
```bash
# 设置GCP项目ID
export GCP_PROJECT_ID=your-project-id

# 部署到Google Cloud
./scripts/deploy-gcp.sh
```

## 环境变量配置

### 开发环境
开发环境变量已内置在配置文件中。

### 生产环境
需要在Google Cloud Run中设置以下环境变量：

**Backend:**
- NODE_ENV=production
- DB_HOST=<cloud-sql-host>
- DB_USER=<db-username>
- DB_PASSWORD=<db-password>
- DB_NAME=immigration_prod
- REDIS_HOST=<redis-host>
- JWT_SECRET=<secure-random-string>
- GCS_BUCKET=immigration-documents-prod

**Frontend:**
- VITE_API_URL=<backend-service-url>

## 监控和日志

### Google Cloud监控
- Cloud Logging: 集中日志管理
- Cloud Monitoring: 性能指标监控
- Error Reporting: 错误跟踪和报告

### 关键指标
- API响应时间 < 200ms
- 前端加载时间 < 3秒
- 系统可用性 > 99.9%
- 错误率 < 0.1%