#!/bin/bash

# 移民服务系统 - 本地测试环境验证脚本
# 任务10: 本地测试环境验证

set -e  # 遇到错误立即退出

echo "🚀 启动移民服务系统测试环境验证..."

# 颜色输出配置
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# 日志函数
log_info() {
    echo -e "${BLUE}ℹ️  $1${NC}"
}

log_success() {
    echo -e "${GREEN}✅ $1${NC}"
}

log_warning() {
    echo -e "${YELLOW}⚠️  $1${NC}"
}

log_error() {
    echo -e "${RED}❌ $1${NC}"
}

# 检查Docker是否运行
check_docker() {
    log_info "检查Docker运行状态..."
    if ! docker info > /dev/null 2>&1; then
        log_error "Docker未运行，请先启动Docker Desktop"
        exit 1
    fi
    log_success "Docker运行正常"
}

# 检查必要文件
check_files() {
    log_info "检查测试环境配置文件..."
    
    local files=(
        "deployment/docker/docker-compose.test.yml"
        "database/init.sql"
        "database/seeds/001_initial_users.sql"
        "backend/Dockerfile"
        "frontend/Dockerfile"
        "deployment/nginx/nginx.test.conf"
    )
    
    for file in "${files[@]}"; do
        if [ ! -f "$file" ]; then
            log_error "缺少必要文件: $file"
            exit 1
        fi
    done
    
    log_success "所有配置文件完整"
}

# 清理现有测试环境
cleanup_environment() {
    log_info "清理现有测试环境..."
    cd deployment/docker
    docker-compose -f docker-compose.test.yml down --volumes --remove-orphans 2>/dev/null || true
    log_success "环境清理完成"
}

# 启动测试环境
start_test_environment() {
    log_info "构建并启动测试环境..."
    cd deployment/docker
    
    # 构建镜像并启动服务
    docker-compose -f docker-compose.test.yml up -d --build
    
    if [ $? -ne 0 ]; then
        log_error "测试环境启动失败"
        exit 1
    fi
    
    log_success "测试环境启动成功"
}

# 等待服务就绪
wait_for_services() {
    log_info "等待服务启动完成..."
    
    local max_attempts=30
    local attempt=1
    
    while [ $attempt -le $max_attempts ]; do
        # 检查PostgreSQL
        if docker-compose -f docker-compose.test.yml exec -T postgres-test pg_isready -U test_user -d immigration_test > /dev/null 2>&1; then
            log_success "PostgreSQL服务就绪"
            break
        fi
        
        echo -n "."
        sleep 2
        attempt=$((attempt + 1))
    done
    
    if [ $attempt -gt $max_attempts ]; then
        log_error "服务启动超时"
        exit 1
    fi
    
    # 额外等待应用启动
    log_info "等待应用服务启动..."
    sleep 30
}

# 验证数据库连接
validate_database() {
    log_info "验证数据库连接和数据..."
    
    # 检查数据库连接
    if ! docker-compose -f docker-compose.test.yml exec -T postgres-test psql -U test_user -d immigration_test -c "SELECT 1;" > /dev/null 2>&1; then
        log_error "数据库连接失败"
        return 1
    fi
    
    # 检查表是否创建
    local tables=$(docker-compose -f docker-compose.test.yml exec -T postgres-test psql -U test_user -d immigration_test -t -c "SELECT tablename FROM pg_tables WHERE schemaname = 'public';")
    
    if [[ $tables == *"users"* ]] && [[ $tables == *"customer_profiles"* ]]; then
        log_success "数据库表结构正确"
    else
        log_error "数据库表结构不完整"
        return 1
    fi
    
    # 检查初始数据
    local user_count=$(docker-compose -f docker-compose.test.yml exec -T postgres-test psql -U test_user -d immigration_test -t -c "SELECT COUNT(*) FROM users;")
    if [ "${user_count// /}" -ge "2" ]; then
        log_success "初始用户数据加载成功"
    else
        log_warning "初始用户数据可能未完全加载"
    fi
}

# 验证Redis连接
validate_redis() {
    log_info "验证Redis连接..."
    
    if docker-compose -f docker-compose.test.yml exec -T redis-test redis-cli ping | grep -q "PONG"; then
        log_success "Redis连接正常"
    else
        log_error "Redis连接失败"
        return 1
    fi
}

# 验证MinIO连接
validate_minio() {
    log_info "验证MinIO连接..."
    
    # 检查MinIO进程
    if docker-compose -f docker-compose.test.yml exec -T minio-test pgrep minio > /dev/null; then
        log_success "MinIO服务运行正常"
    else
        log_error "MinIO服务异常"
        return 1
    fi
}

# 运行后端单元测试
run_backend_tests() {
    log_info "运行后端单元测试..."
    
    if docker-compose -f docker-compose.test.yml exec -T backend-test npm test; then
        log_success "后端单元测试通过"
    else
        log_error "后端单元测试失败"
        return 1
    fi
}

# 运行前端单元测试  
run_frontend_tests() {
    log_info "运行前端单元测试..."
    
    if docker-compose -f docker-compose.test.yml exec -T frontend-test npm test; then
        log_success "前端单元测试通过"
    else
        log_error "前端单元测试失败"
        return 1
    fi
}

# 运行集成测试
run_integration_tests() {
    log_info "运行API集成测试..."
    
    if docker-compose -f docker-compose.test.yml exec -T backend-test npm run test:integration; then
        log_success "API集成测试通过"
    else
        log_error "API集成测试失败"
        return 1
    fi
}

# 验证HTTP服务
validate_http_services() {
    log_info "验证HTTP服务访问..."
    
    # 检查Nginx代理是否工作
    if curl -s -o /dev/null -w "%{http_code}" http://localhost:8080 | grep -q "200\|302\|304"; then
        log_success "前端服务访问正常 (http://localhost:8080)"
    else
        log_warning "前端服务可能未完全就绪"
    fi
    
    # 检查后端API健康状态
    if docker-compose -f docker-compose.test.yml exec -T backend-test curl -s http://localhost:3001/health > /dev/null 2>&1; then
        log_success "后端API服务正常"
    else
        log_warning "后端API健康检查失败"
    fi
}

# 生成测试报告
generate_test_report() {
    log_info "生成测试验证报告..."
    
    local report_file="test-validation-report-$(date +%Y%m%d-%H%M%S).txt"
    
    cat > "$report_file" << EOF
# 移民服务系统 - 本地测试环境验证报告
生成时间: $(date)
任务: 任务10 - 本地测试环境验证

## 验证结果
EOF

    # 服务状态检查
    echo "## 服务状态" >> "$report_file"
    docker-compose -f docker-compose.test.yml ps >> "$report_file" 2>/dev/null || echo "无法获取服务状态" >> "$report_file"
    
    # 容器日志摘要（错误日志）
    echo "" >> "$report_file"
    echo "## 错误日志摘要" >> "$report_file"
    
    for service in postgres-test redis-test minio-test backend-test frontend-test nginx-test; do
        echo "### $service" >> "$report_file"
        docker-compose -f docker-compose.test.yml logs --tail=10 "$service" 2>/dev/null | grep -i error || echo "无错误日志" >> "$report_file"
        echo "" >> "$report_file"
    done
    
    log_success "测试报告已生成: $report_file"
}

# 清理测试环境
cleanup_after_tests() {
    if [ "$1" == "cleanup" ]; then
        log_info "清理测试环境..."
        docker-compose -f docker-compose.test.yml down --volumes
        log_success "测试环境已清理"
    else
        log_info "测试环境保持运行状态，可通过 http://localhost:8080 访问"
        echo "如需清理环境，运行: $0 cleanup"
    fi
}

# 主执行流程
main() {
    local cleanup_mode="$1"
    
    echo "================================================================"
    echo "🧪 移民服务系统 - 本地测试环境验证"
    echo "================================================================"
    
    # 执行验证步骤
    check_docker
    check_files
    cleanup_environment
    start_test_environment
    wait_for_services
    
    # 服务验证
    validate_database || log_warning "数据库验证存在问题"
    validate_redis || log_warning "Redis验证存在问题"
    validate_minio || log_warning "MinIO验证存在问题"
    
    # 运行测试
    run_backend_tests || log_warning "后端测试存在问题"
    run_frontend_tests || log_warning "前端测试存在问题"
    run_integration_tests || log_warning "集成测试存在问题"
    
    # HTTP服务验证
    validate_http_services
    
    # 生成报告
    generate_test_report
    
    # 清理处理
    cleanup_after_tests "$cleanup_mode"
    
    echo "================================================================"
    log_success "本地测试环境验证完成！"
    echo "================================================================"
}

# 脚本入口
if [ "$1" == "cleanup" ]; then
    main "cleanup"
else
    main
fi