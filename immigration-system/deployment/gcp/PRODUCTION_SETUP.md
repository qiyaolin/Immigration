# Google Cloud Production Environment Setup Guide

## 概述

此文档详细说明如何在Google Cloud Platform上部署移民服务管理系统的生产环境。

## 前置条件

### 1. 本地工具安装
```bash
# Google Cloud SDK
curl https://sdk.cloud.google.com | bash
exec -l $SHELL

# Terraform
wget https://releases.hashicorp.com/terraform/1.6.0/terraform_1.6.0_linux_amd64.zip
unzip terraform_1.6.0_linux_amd64.zip
sudo mv terraform /usr/local/bin/
```

### 2. GCP项目准备
```bash
# 登录Google Cloud
gcloud auth login

# 创建新项目（如果需要）
gcloud projects create immigration-system-prod --name="Immigration System Production"

# 设置项目
gcloud config set project immigration-system-prod

# 启用计费账户
gcloud billing accounts list
gcloud billing projects link immigration-system-prod --billing-account=XXXXXX-XXXXXX-XXXXXX
```

## 部署步骤

### Step 1: 配置环境变量

1. 复制环境变量模板：
```bash
cp .env.production.example .env.production
```

2. 编辑 `.env.production` 文件，填入实际值：
```bash
# 必须配置的变量
GCP_PROJECT_ID=your-actual-project-id
DB_PASSWORD=your-secure-database-password-min-16-chars
JWT_SECRET=your-jwt-secret-key-minimum-32-characters-long
ENCRYPTION_KEY=your-encryption-key-exactly-32-characters
REDIS_PASSWORD=your-redis-auth-string-min-16-chars
```

### Step 2: 配置Terraform变量

1. 复制Terraform变量模板：
```bash
cd terraform
cp terraform.tfvars.example terraform.tfvars
```

2. 编辑 `terraform.tfvars` 文件，配置实际值

### Step 3: 执行自动化部署

运行自动化部署脚本：
```bash
chmod +x deploy-production.sh
./deploy-production.sh
```

或者手动执行以下步骤：

#### 3.1 创建基础设施
```bash
cd terraform
terraform init
terraform plan
terraform apply
```

#### 3.2 配置密钥
```bash
# 创建Secret Manager密钥
echo "your-db-password" | gcloud secrets create db-password --data-file=-
echo "your-jwt-secret" | gcloud secrets create jwt-secret --data-file=-
echo "your-redis-password" | gcloud secrets create redis-password --data-file=-
echo "your-encryption-key" | gcloud secrets create encryption-key --data-file=-
```

#### 3.3 构建和部署
```bash
# 回到项目根目录
cd ..

# 提交构建
gcloud builds submit --config=cloudbuild.yaml
```

## 生产环境架构

### 服务组件
- **Frontend**: Cloud Run (React + Nginx)
- **Backend**: Cloud Run (Node.js + Express)
- **Database**: Cloud SQL for PostgreSQL
- **Cache**: Cloud Memorystore for Redis
- **Storage**: Cloud Storage
- **Load Balancer**: Cloud Load Balancer + Cloud CDN

### 网络配置
- **VPC**: 自定义VPC网络
- **Firewall**: 严格的防火墙规则
- **SSL/TLS**: 管理SSL证书
- **CDN**: 全球内容分发网络

### 监控和日志
- **Logging**: Cloud Logging
- **Monitoring**: Cloud Monitoring
- **Alerting**: 基于关键指标的告警
- **Uptime**: 服务可用性监控

## 安全配置

### 1. IAM和权限
- 最小权限原则
- 服务账户隔离
- 定期权限审查

### 2. 网络安全
- VPC私有网络
- 防火墙规则
- DDoS防护

### 3. 数据保护
- 静态数据加密
- 传输数据加密
- 备份和恢复

## 性能优化

### 1. 自动扩缩容
```yaml
# Backend auto-scaling
min_instances: 1
max_instances: 50
target_cpu_utilization: 60%

# Frontend auto-scaling  
min_instances: 1
max_instances: 10
target_cpu_utilization: 80%
```

### 2. 缓存策略
- **Redis**: 会话和API缓存
- **CDN**: 静态资源缓存
- **Browser**: 客户端缓存

### 3. 数据库优化
- 连接池配置
- 查询优化
- 索引策略
- 自动备份

## 监控指标

### 关键性能指标 (KPIs)
- **可用性**: 99.9% SLA
- **响应时间**: API < 200ms, 页面 < 3s
- **错误率**: < 0.1%
- **并发用户**: 支持500+并发

### 告警设置
```yaml
alerts:
  - metric: response_time
    threshold: 500ms
    duration: 5min
    
  - metric: error_rate
    threshold: 1%
    duration: 2min
    
  - metric: cpu_utilization
    threshold: 80%
    duration: 10min
    
  - metric: memory_utilization
    threshold: 85%
    duration: 5min
```

## 维护和更新

### 1. 版本发布流程
1. 本地开发和测试
2. 代码提交到main分支
3. CI/CD自动构建和部署
4. 生产环境验证
5. 监控和回滚准备

### 2. 数据库迁移
```bash
# 备份数据库
gcloud sql export sql immigration-db-prod gs://backup-bucket/backup-$(date +%Y%m%d).sql

# 运行迁移
npm run migrate:production

# 验证迁移
npm run migrate:status
```

### 3. 回滚策略
```bash
# 快速回滚到上一版本
gcloud run services update immigration-backend --image=gcr.io/PROJECT_ID/immigration-backend:PREVIOUS_SHA
gcloud run services update immigration-frontend --image=gcr.io/PROJECT_ID/immigration-frontend:PREVIOUS_SHA
```

## 成本优化

### 1. 资源配置
- 根据实际使用量调整CPU和内存
- 设置合理的自动扩缩容策略
- 使用preemptible实例（如适用）

### 2. 存储优化
- 定期清理过期数据
- 使用生命周期策略
- 压缩和归档旧文件

### 3. 网络优化
- 优化数据传输
- 使用CDN减少带宽成本
- 合理配置缓存策略

## 故障排除

### 常见问题
1. **服务启动失败**: 检查环境变量和密钥配置
2. **数据库连接问题**: 验证Cloud SQL配置和网络连接
3. **权限问题**: 检查IAM角色和服务账户权限
4. **性能问题**: 查看监控指标和日志

### 调试命令
```bash
# 查看服务日志
gcloud logging read "resource.type=cloud_run_revision AND resource.labels.service_name=immigration-backend"

# 检查服务状态
gcloud run services describe immigration-backend --region=us-central1

# 查看数据库状态
gcloud sql instances describe immigration-db-prod
```

## 联系支持

如遇到问题，请按以下顺序排查：
1. 查看本文档的故障排除部分
2. 检查Cloud Console的错误日志
3. 查看监控面板中的异常指标
4. 联系开发团队技术支持