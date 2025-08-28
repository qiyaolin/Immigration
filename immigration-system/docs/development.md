# 开发指南

## 环境要求

- Node.js 18.17.0
- Docker Desktop
- Git

## 开发环境设置

### 1. 克隆项目
```bash
git clone <repository-url>
cd immigration-system
```

### 2. 启动开发环境
```bash
# 启动Docker服务
./scripts/setup-dev.sh

# 启动后端开发服务器
cd backend
npm run dev

# 启动前端开发服务器
cd frontend
npm run dev
```

### 3. 访问应用
- 前端: http://localhost:3000
- 后端API: http://localhost:3001
- MinIO控制台: http://localhost:9001

## 项目结构

```
immigration-system/
├── backend/           # Express.js + TypeScript 后端
├── frontend/          # React + TypeScript 前端
├── database/          # 数据库脚本和迁移
├── deployment/        # Docker和GCP配置
├── scripts/           # 自动化脚本
└── docs/             # 项目文档
```

## 开发工作流

1. 创建功能分支
2. 本地开发和测试
3. 提交代码到分支
4. 创建Pull Request
5. 代码审查和测试
6. 合并到主分支
7. 自动部署到生产环境

## 代码规范

- 使用TypeScript严格模式
- 遵循ESLint配置
- 组件使用函数式写法
- API使用RESTful风格
- 数据库使用TypeORM迁移