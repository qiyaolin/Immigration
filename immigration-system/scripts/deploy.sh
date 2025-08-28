#!/bin/bash

# =======================================================================
# 移民服务系统自动化部署脚本
# 支持开发、测试和生产环境的自动化部署
# =======================================================================

set -euo pipefail  # 严格模式：出错即停止

# 脚本版本和基本信息
SCRIPT_VERSION="1.0.0"
SCRIPT_NAME="Immigration System Deployment Script"

# 默认配置
DEFAULT_ENV="development"
DEFAULT_COMPOSE_FILE="docker-compose.dev.yml"
DEFAULT_TIMEOUT=300

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
PURPLE='\033[0;35m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

# 日志函数
log() {
    echo -e "${CYAN}[$(date +'%Y-%m-%d %H:%M:%S')]${NC} $1"
}

log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# 显示帮助信息
show_help() {
    cat << EOF
$SCRIPT_NAME v$SCRIPT_VERSION

用法: $0 [选项] <命令> [环境]

命令:
  deploy       部署系统 (默认)
  start        启动服务
  stop         停止服务
  restart      重启服务
  status       查看服务状态
  logs         查看服务日志
  update       更新镜像并重新部署
  backup       备份数据库
  rollback     回滚到上一个版本
  health       健康检查
  cleanup      清理未使用的资源

环境:
  development  开发环境 (默认)
  test         测试环境
  staging      预发布环境
  production   生产环境

选项:
  -h, --help              显示此帮助信息
  -v, --version           显示脚本版本
  -f, --force             强制执行操作
  -q, --quiet             静默模式
  --no-backup             跳过数据库备份
  --skip-migration        跳过数据库迁移
  --build-cache           使用构建缓存
  --timeout SECONDS       设置超时时间 (默认: $DEFAULT_TIMEOUT秒)

示例:
  $0 deploy development           # 部署开发环境
  $0 start production             # 启动生产环境
  $0 update staging --force       # 强制更新预发布环境
  $0 backup production            # 备份生产数据库
  $0 health --timeout 60          # 60秒超时的健康检查

环境变量:
  DOCKER_COMPOSE_FILE    自定义compose文件路径
  DEPLOYMENT_TIMEOUT     部署超时时间
  BACKUP_RETENTION_DAYS  备份保留天数 (默认: 7)
EOF
}

# 显示版本信息
show_version() {
    echo "$SCRIPT_NAME v$SCRIPT_VERSION"
}

# 检查必需的工具
check_prerequisites() {
    local missing_tools=()
    
    for tool in docker docker-compose git curl jq; do
        if ! command -v "$tool" &> /dev/null; then
            missing_tools+=("$tool")
        fi
    done
    
    if [[ ${#missing_tools[@]} -gt 0 ]]; then
        log_error "缺少必需的工具: ${missing_tools[*]}"
        log_info "请安装缺少的工具后重试"
        exit 1
    fi
    
    # 检查Docker是否运行
    if ! docker info &> /dev/null; then
        log_error "Docker daemon未运行，请启动Docker"
        exit 1
    fi
    
    log_success "所有必需工具检查完毕"
}

# 设置环境变量
setup_environment() {
    local env="$1"
    
    # 根据环境选择compose文件
    case "$env" in
        development|dev)
            ENVIRONMENT="development"
            COMPOSE_FILE="${DOCKER_COMPOSE_FILE:-deployment/docker/docker-compose.dev.yml}"
            ENV_FILE=".env.development"
            ;;
        test|testing)
            ENVIRONMENT="test"
            COMPOSE_FILE="${DOCKER_COMPOSE_FILE:-deployment/docker/docker-compose.test.yml}"
            ENV_FILE=".env.test"
            ;;
        staging|stage)
            ENVIRONMENT="staging"
            COMPOSE_FILE="${DOCKER_COMPOSE_FILE:-deployment/docker/docker-compose.prod.yml}"
            ENV_FILE=".env.staging"
            ;;
        production|prod)
            ENVIRONMENT="production"
            COMPOSE_FILE="${DOCKER_COMPOSE_FILE:-deployment/docker/docker-compose.prod.yml}"
            ENV_FILE=".env.production"
            ;;
        *)
            log_error "未知的环境: $env"
            log_info "支持的环境: development, test, staging, production"
            exit 1
            ;;
    esac
    
    # 检查compose文件是否存在
    if [[ ! -f "$COMPOSE_FILE" ]]; then
        log_error "Compose文件不存在: $COMPOSE_FILE"
        exit 1
    fi
    
    # 检查环境变量文件
    if [[ ! -f "$ENV_FILE" ]]; then
        log_warning "环境变量文件不存在: $ENV_FILE，将使用默认值"
    fi
    
    log_info "环境: $ENVIRONMENT"
    log_info "Compose文件: $COMPOSE_FILE"
    log_info "环境变量文件: $ENV_FILE"
    
    # 导出环境变量
    export ENVIRONMENT
    export COMPOSE_FILE
    export ENV_FILE
}

# 检查服务健康状态
check_health() {
    local timeout="${1:-$DEFAULT_TIMEOUT}"
    local services=("backend" "frontend" "postgres" "redis")
    
    log_info "开始健康检查 (超时: ${timeout}秒)..."
    
    local start_time=$(date +%s)
    
    for service in "${services[@]}"; do
        log_info "检查服务: $service"
        
        local attempts=0
        local max_attempts=$((timeout / 5))
        
        while [[ $attempts -lt $max_attempts ]]; do
            if docker-compose -f "$COMPOSE_FILE" ps "$service" | grep -q "Up"; then
                local health_status=$(docker-compose -f "$COMPOSE_FILE" ps -q "$service" | xargs docker inspect --format='{{.State.Health.Status}}' 2>/dev/null || echo "no-health-check")
                
                if [[ "$health_status" == "healthy" || "$health_status" == "no-health-check" ]]; then
                    log_success "服务 $service 状态正常"
                    break
                fi
            fi
            
            ((attempts++))
            sleep 5
        done
        
        if [[ $attempts -eq $max_attempts ]]; then
            log_error "服务 $service 健康检查失败"
            return 1
        fi
    done
    
    local end_time=$(date +%s)
    local duration=$((end_time - start_time))
    
    log_success "所有服务健康检查通过 (耗时: ${duration}秒)"
}

# 数据库备份
backup_database() {
    local backup_dir="backups"
    local timestamp=$(date +%Y%m%d_%H%M%S)
    local backup_file="$backup_dir/immigration_db_backup_${timestamp}.sql"
    
    log_info "开始数据库备份..."
    
    # 创建备份目录
    mkdir -p "$backup_dir"
    
    # 获取数据库连接信息
    local db_container=$(docker-compose -f "$COMPOSE_FILE" ps -q postgres)
    
    if [[ -z "$db_container" ]]; then
        log_error "未找到PostgreSQL容器"
        return 1
    fi
    
    # 执行备份
    if docker exec "$db_container" pg_dumpall -c -U postgres > "$backup_file"; then
        log_success "数据库备份完成: $backup_file"
        
        # 压缩备份文件
        gzip "$backup_file"
        log_success "备份文件已压缩: ${backup_file}.gz"
        
        # 清理旧备份 (保留7天)
        local retention_days=${BACKUP_RETENTION_DAYS:-7}
        find "$backup_dir" -name "immigration_db_backup_*.sql.gz" -mtime +$retention_days -delete
        log_info "已清理 $retention_days 天前的备份文件"
        
    else
        log_error "数据库备份失败"
        return 1
    fi
}

# 执行数据库迁移
run_migrations() {
    log_info "执行数据库迁移..."
    
    if docker-compose -f "$COMPOSE_FILE" exec -T backend npm run migrate; then
        log_success "数据库迁移完成"
    else
        log_error "数据库迁移失败"
        return 1
    fi
}

# 部署服务
deploy_service() {
    local skip_backup="${SKIP_BACKUP:-false}"
    local skip_migration="${SKIP_MIGRATION:-false}"
    
    log_info "开始部署 $ENVIRONMENT 环境..."
    
    # 生产环境备份数据库
    if [[ "$ENVIRONMENT" == "production" && "$skip_backup" != "true" ]]; then
        log_info "生产环境部署，先备份数据库..."
        backup_database || {
            log_error "数据库备份失败，部署终止"
            return 1
        }
    fi
    
    # 拉取最新镜像
    log_info "拉取最新镜像..."
    docker-compose -f "$COMPOSE_FILE" pull
    
    # 停止现有服务
    log_info "停止现有服务..."
    docker-compose -f "$COMPOSE_FILE" down --remove-orphans
    
    # 启动服务
    log_info "启动服务..."
    docker-compose -f "$COMPOSE_FILE" up -d
    
    # 等待服务就绪
    log_info "等待服务启动..."
    sleep 30
    
    # 执行数据库迁移
    if [[ "$skip_migration" != "true" ]]; then
        run_migrations || {
            log_error "数据库迁移失败，回滚服务"
            docker-compose -f "$COMPOSE_FILE" down
            return 1
        }
    fi
    
    # 健康检查
    if check_health; then
        log_success "$ENVIRONMENT 环境部署成功！"
        show_service_info
    else
        log_error "健康检查失败，部署可能存在问题"
        return 1
    fi
}

# 启动服务
start_services() {
    log_info "启动 $ENVIRONMENT 环境服务..."
    docker-compose -f "$COMPOSE_FILE" up -d
    
    sleep 10
    check_health 60 && log_success "服务启动完成" || log_error "服务启动失败"
}

# 停止服务
stop_services() {
    log_info "停止 $ENVIRONMENT 环境服务..."
    docker-compose -f "$COMPOSE_FILE" down --remove-orphans
    log_success "服务已停止"
}

# 重启服务
restart_services() {
    log_info "重启 $ENVIRONMENT 环境服务..."
    docker-compose -f "$COMPOSE_FILE" restart
    
    sleep 15
    check_health 90 && log_success "服务重启完成" || log_error "服务重启失败"
}

# 显示服务状态
show_status() {
    log_info "$ENVIRONMENT 环境服务状态:"
    docker-compose -f "$COMPOSE_FILE" ps
    
    echo ""
    log_info "系统资源使用情况:"
    docker stats --no-stream --format "table {{.Container}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.NetIO}}\t{{.BlockIO}}"
}

# 显示服务日志
show_logs() {
    local service="${1:-}"
    local lines="${2:-100}"
    
    if [[ -n "$service" ]]; then
        log_info "显示服务 $service 的日志 (最近 $lines 行):"
        docker-compose -f "$COMPOSE_FILE" logs --tail="$lines" -f "$service"
    else
        log_info "显示所有服务日志 (最近 $lines 行):"
        docker-compose -f "$COMPOSE_FILE" logs --tail="$lines" -f
    fi
}

# 更新服务
update_services() {
    log_info "更新 $ENVIRONMENT 环境..."
    
    # 拉取最新代码 (如果是从git部署)
    if [[ -d ".git" ]]; then
        log_info "拉取最新代码..."
        git pull origin main || log_warning "代码拉取失败，使用现有代码"
    fi
    
    # 重新构建并部署
    docker-compose -f "$COMPOSE_FILE" pull
    docker-compose -f "$COMPOSE_FILE" up -d --build
    
    sleep 20
    check_health && log_success "服务更新完成" || log_error "服务更新失败"
}

# 回滚服务
rollback_service() {
    log_info "回滚 $ENVIRONMENT 环境..."
    
    # 这里应该实现具体的回滚逻辑
    # 例如：恢复到上一个Docker镜像版本
    log_warning "回滚功能需要结合CI/CD系统实现"
    log_info "建议手动指定要回滚的镜像版本"
}

# 清理资源
cleanup_resources() {
    log_info "清理未使用的Docker资源..."
    
    # 清理悬空镜像
    docker image prune -f
    
    # 清理未使用的卷
    docker volume prune -f
    
    # 清理网络
    docker network prune -f
    
    # 清理构建缓存
    docker builder prune -f
    
    log_success "资源清理完成"
    
    # 显示磁盘使用情况
    docker system df
}

# 显示服务信息
show_service_info() {
    echo ""
    log_info "=== 服务访问信息 ==="
    
    case "$ENVIRONMENT" in
        development)
            echo "前端地址: http://localhost:3000"
            echo "后端API: http://localhost:3001"
            echo "数据库: localhost:5432"
            echo "Redis: localhost:6379"
            echo "MinIO控制台: http://localhost:9001"
            ;;
        production)
            echo "系统地址: https://immigration-system.com"
            echo "API地址: https://api.immigration-system.com"
            echo "管理控制台: https://admin.immigration-system.com"
            ;;
        *)
            echo "请查看具体的服务配置文件获取访问信息"
            ;;
    esac
    
    echo ""
    log_info "=== 管理命令 ==="
    echo "查看日志: $0 logs $ENVIRONMENT [服务名]"
    echo "查看状态: $0 status $ENVIRONMENT"
    echo "健康检查: $0 health $ENVIRONMENT"
    echo "停止服务: $0 stop $ENVIRONMENT"
}

# 解析命令行参数
parse_arguments() {
    FORCE=false
    QUIET=false
    SKIP_BACKUP=false
    SKIP_MIGRATION=false
    BUILD_CACHE=false
    TIMEOUT=$DEFAULT_TIMEOUT
    
    while [[ $# -gt 0 ]]; do
        case $1 in
            -h|--help)
                show_help
                exit 0
                ;;
            -v|--version)
                show_version
                exit 0
                ;;
            -f|--force)
                FORCE=true
                shift
                ;;
            -q|--quiet)
                QUIET=true
                shift
                ;;
            --no-backup)
                SKIP_BACKUP=true
                shift
                ;;
            --skip-migration)
                SKIP_MIGRATION=true
                shift
                ;;
            --build-cache)
                BUILD_CACHE=true
                shift
                ;;
            --timeout)
                TIMEOUT="$2"
                shift 2
                ;;
            -*)
                log_error "未知选项: $1"
                show_help
                exit 1
                ;;
            *)
                break
                ;;
        esac
    done
    
    # 导出选项变量
    export FORCE QUIET SKIP_BACKUP SKIP_MIGRATION BUILD_CACHE TIMEOUT
    
    # 获取命令和环境
    COMMAND="${1:-deploy}"
    ENVIRONMENT_ARG="${2:-$DEFAULT_ENV}"
}

# 主函数
main() {
    # 解析参数
    parse_arguments "$@"
    
    # 显示脚本信息
    if [[ "$QUIET" != "true" ]]; then
        log "开始执行 $SCRIPT_NAME v$SCRIPT_VERSION"
    fi
    
    # 检查先决条件
    check_prerequisites
    
    # 设置环境
    setup_environment "$ENVIRONMENT_ARG"
    
    # 执行命令
    case "$COMMAND" in
        deploy)
            deploy_service
            ;;
        start)
            start_services
            ;;
        stop)
            stop_services
            ;;
        restart)
            restart_services
            ;;
        status)
            show_status
            ;;
        logs)
            show_logs "${3:-}" "${4:-100}"
            ;;
        update)
            update_services
            ;;
        backup)
            backup_database
            ;;
        rollback)
            rollback_service
            ;;
        health)
            check_health "$TIMEOUT"
            ;;
        cleanup)
            cleanup_resources
            ;;
        *)
            log_error "未知命令: $COMMAND"
            show_help
            exit 1
            ;;
    esac
}

# 错误处理
trap 'log_error "脚本执行过程中发生错误，退出码: $?"' ERR

# 执行主函数
main "$@"