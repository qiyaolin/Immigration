#!/bin/bash

echo "🚀 设置移民服务系统开发环境..."

# 检查Docker是否运行
if ! docker info > /dev/null 2>&1; then
    echo "❌ Docker未运行，请先启动Docker Desktop"
    exit 1
fi

echo "📦 启动开发环境Docker服务..."
cd deployment/docker
docker-compose -f docker-compose.dev.yml down
docker-compose -f docker-compose.dev.yml up -d

echo "⏳ 等待服务启动..."
sleep 30

echo "📝 安装后端依赖..."
cd ../../backend
npm install

echo "📝 安装前端依赖..."
cd ../frontend
npm install

echo "🗄️ 初始化数据库..."
cd ../backend
npm run migration:run

echo "✅ 开发环境设置完成！"
echo ""
echo "🌐 服务地址:"
echo "  前端: http://localhost:3000"
echo "  后端: http://localhost:3001"
echo "  PostgreSQL: localhost:5432"
echo "  Redis: localhost:6379"
echo "  MinIO Console: http://localhost:9001"
echo ""
echo "🚀 启动开发服务器:"
echo "  后端: cd backend && npm run dev"
echo "  前端: cd frontend && npm run dev"