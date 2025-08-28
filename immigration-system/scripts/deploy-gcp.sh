#!/bin/bash

echo "☁️ 部署移民服务系统到Google Cloud Platform..."

# 检查必要的环境变量
if [ -z "$GCP_PROJECT_ID" ]; then
    echo "❌ 请设置GCP_PROJECT_ID环境变量"
    exit 1
fi

# 设置项目
gcloud config set project $GCP_PROJECT_ID

echo "🏗️ 创建基础设施..."

# 创建Cloud SQL实例
echo "📊 创建Cloud SQL数据库..."
gcloud sql instances create immigration-db \
    --database-version=POSTGRES_15 \
    --tier=db-g1-small \
    --region=us-central1 \
    --storage-type=SSD \
    --storage-size=20GB \
    --backup-start-time=02:00

# 创建数据库
gcloud sql databases create immigration_prod --instance=immigration-db

# 创建Redis实例
echo "🔴 创建Redis缓存..."
gcloud redis instances create immigration-cache \
    --size=1 \
    --region=us-central1 \
    --redis-version=redis_7_0

# 创建存储桶
echo "📁 创建Cloud Storage存储桶..."
gsutil mb gs://immigration-documents-prod

echo "🚀 构建并部署应用..."

# 构建镜像
gcloud builds submit --config=deployment/gcp/cloudbuild.yaml

echo "✅ 部署完成！"
echo ""
echo "🌐 应用地址:"
gcloud run services describe immigration-frontend --region=us-central1 --format='value(status.url)'