#!/bin/bash

echo "🧪 设置移民服务系统测试环境..."

# 检查Docker是否运行
if ! docker info > /dev/null 2>&1; then
    echo "❌ Docker未运行，请先启动Docker Desktop"
    exit 1
fi

echo "📦 构建并启动测试环境..."
cd deployment/docker
docker-compose -f docker-compose.test.yml down
docker-compose -f docker-compose.test.yml up -d --build

echo "⏳ 等待服务启动..."
sleep 60

echo "🧪 运行后端单元测试..."
docker-compose -f docker-compose.test.yml exec backend-test npm test

echo "🧪 运行前端单元测试..."
docker-compose -f docker-compose.test.yml exec frontend-test npm test

echo "🧪 运行API集成测试..."
docker-compose -f docker-compose.test.yml exec backend-test npm run test:integration

echo "🌐 测试环境地址: http://localhost:8080"
echo ""
echo "✅ 测试环境设置完成！"