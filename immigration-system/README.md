# 移民服务管理系统

一个专为移民服务机构设计的客户关系和案件管理系统。

## 功能特性

- 🔐 用户认证和权限管理
- 👥 客户信息管理
- 📋 案件跟踪管理
- 📄 文档上传和审核
- 📊 数据分析和报表
- 🌐 多语言支持 (中文、英文、法文)

## 技术栈

### 后端
- Node.js 18.17.0
- Express.js 4.18.2
- TypeScript 5.1.6
- TypeORM 0.3.17
- PostgreSQL 15
- Redis 7
- JWT认证

### 前端
- React 18.2.0
- TypeScript 5.1.6
- Ant Design 5.8.4
- Zustand状态管理
- Vite构建工具

### 基础设施
- Docker容器化
- Google Cloud Platform
- Cloud Run无服务器部署
- Cloud SQL托管数据库

## 快速开始

### 开发环境
```bash
# 设置开发环境
./scripts/setup-dev.sh

# 启动后端服务
cd backend && npm run dev

# 启动前端服务
cd frontend && npm run dev
```

### 测试环境
```bash
# 启动测试环境
./scripts/setup-test.sh
```

### 生产部署
```bash
# 部署到Google Cloud
export GCP_PROJECT_ID=your-project-id
./scripts/deploy-gcp.sh
```

## 目录结构

```
immigration-system/
├── backend/           # Express.js后端API
├── frontend/          # React前端应用
├── database/          # 数据库脚本
├── deployment/        # 部署配置
├── scripts/           # 自动化脚本
└── docs/             # 项目文档
```

## 文档

- [开发指南](docs/development.md)
- [API文档](docs/api.md)
- [部署指南](docs/deployment.md)

## 许可证

MIT License