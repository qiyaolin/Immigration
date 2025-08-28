#!/bin/bash

# =======================================================================
# 移民服务系统回滚脚本
# 支持应用和数据库的安全回滚操作
# =======================================================================

set -euo pipefail

# 脚本配置
SCRIPT_VERSION="1.0.0"
SCRIPT_NAME="Immigration System Rollback Script"

# 默认配置
DEFAULT_ENV="development"
ROLLBACK_TIMEOUT=300
BACKUP_DIR="backups"
DEPLOYMENT_HISTORY_FILE="deployment-history.json"

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

# 日志函数
log() {
    echo -e "${BLUE}[$(date +'%Y-%m-%d %H:%M:%S')]${NC} $1"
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

用法: $0 [选项] <回滚类型> [环境] [目标版本/时间点]

回滚类型:
  app          应用回滚 (回滚到上一个Docker镜像版本)
  database     数据库回滚 (从备份恢复)
  full         完整回滚 (应用 + 数据库)
  config       配置回滚 (恢复配置文件)

环境:
  development  开发环境 (默认)
  staging      预发布环境
  production   生产环境

选项:
  -h, --help              显示此帮助信息
  -v, --version           显示脚本版本
  -f, --force             强制执行回滚 (跳过确认)
  -l, --list              列出可用的回滚点
  --dry-run               预览回滚操作 (不实际执行)
  --backup-before         回滚前创建备份
  --timeout SECONDS       设置超时时间 (默认: $ROLLBACK_TIMEOUT秒)

示例:
  $0 app production                    # 回滚生产环境应用到上一版本
  $0 database staging 20241125_143000  # 回滚数据库到指定备份时间点
  $0 full production --backup-before   # 完整回滚并在回滚前备份
  $0 -l production                     # 列出生产环境的回滚点
  $0 --dry-run app staging             # 预览应用回滚操作

环境变量:
  ROLLBACK_CONFIRM_TIMEOUT    确认超时时间 (默认: 30秒)
  BACKUP_RETENTION_DAYS       备份保留天数 (默认: 30天)
  DOCKER_REGISTRY            Docker镜像仓库地址
EOF
}

# 初始化回滚环境
init_rollback_environment() {
    local env="$1"
    
    case "$env" in
        development|dev)
            ENVIRONMENT="development"
            COMPOSE_FILE="deployment/docker/docker-compose.dev.yml"
            ;;
        staging|stage)
            ENVIRONMENT="staging"
            COMPOSE_FILE="deployment/docker/docker-compose.prod.yml"
            ;;
        production|prod)
            ENVIRONMENT="production"
            COMPOSE_FILE="deployment/docker/docker-compose.prod.yml"
            ;;
        *)
            log_error "未知环境: $env"
            exit 1
            ;;
    esac
    
    # 创建必要的目录
    mkdir -p "$BACKUP_DIR"
    mkdir -p "logs"
    
    log "初始化 $ENVIRONMENT 环境回滚配置"
}

# 记录部署历史
record_deployment() {
    local version="$1"
    local timestamp=$(date -Iseconds)
    local deployment_record
    
    # 创建部署记录
    deployment_record=$(cat << EOF
{
  "timestamp": "$timestamp",
  "environment": "$ENVIRONMENT",
  "version": "$version",
  "images": {
    "backend": "$(docker-compose -f "$COMPOSE_FILE" images -q backend | head -1)",
    "frontend": "$(docker-compose -f "$COMPOSE_FILE" images -q frontend | head -1)"
  },
  "git_commit": "$(git rev-parse HEAD 2>/dev/null || echo 'unknown')",
  "git_branch": "$(git branch --show-current 2>/dev/null || echo 'unknown')"
}
EOF
    )
    
    # 更新历史文件
    if [[ -f "$DEPLOYMENT_HISTORY_FILE" ]]; then
        # 添加到现有历史
        local temp_file=$(mktemp)
        jq ". += [$deployment_record]" "$DEPLOYMENT_HISTORY_FILE" > "$temp_file"
        mv "$temp_file" "$DEPLOYMENT_HISTORY_FILE"
    else
        # 创建新历史文件
        echo "[$deployment_record]" > "$DEPLOYMENT_HISTORY_FILE"
    fi
    
    log "部署历史已记录: $version"
}

# 列出可用的回滚点
list_rollback_points() {
    log "=== $ENVIRONMENT 环境可用回滚点 ==="
    
    echo ""
    echo "📦 应用版本历史:"
    if [[ -f "$DEPLOYMENT_HISTORY_FILE" ]]; then
        jq -r --arg env "$ENVIRONMENT" '
        .[] | select(.environment == $env) | 
        "\(.timestamp) | \(.version) | \(.git_commit[0:8]) | \(.git_branch)"
        ' "$DEPLOYMENT_HISTORY_FILE" | head -10 | while IFS='|' read -r timestamp version commit branch; do
            echo "  $timestamp - $version ($commit on $branch)"
        done
    else
        echo "  没有找到部署历史记录"
    fi
    
    echo ""
    echo "🗄️ 数据库备份:"
    if [[ -d "$BACKUP_DIR" ]]; then
        find "$BACKUP_DIR" -name "immigration_db_backup_*.sql.gz" -printf "%T@ %p\n" | \
        sort -nr | head -10 | while read -r timestamp filepath; do
            local backup_time=$(date -d "@$timestamp" '+%Y-%m-%d %H:%M:%S')
            local backup_name=$(basename "$filepath" .gz)
            echo "  $backup_time - $backup_name"
        done
    else
        echo "  没有找到数据库备份"
    fi
    
    echo ""
    echo "⚙️ 配置备份:"
    if [[ -d "config-backups" ]]; then
        find "config-backups" -name "config_backup_*.tar.gz" -printf "%T@ %p\n" | \
        sort -nr | head -5 | while read -r timestamp filepath; do
            local backup_time=$(date -d "@$timestamp" '+%Y-%m-%d %H:%M:%S')
            local backup_name=$(basename "$filepath" .tar.gz)
            echo "  $backup_time - $backup_name"
        done
    else
        echo "  没有找到配置备份"
    fi
}

# 获取确认
get_confirmation() {
    local operation="$1"
    local target="${2:-}"
    
    if [[ "$FORCE" == "true" ]]; then
        return 0
    fi
    
    echo ""
    log_warning "⚠️  准备执行回滚操作 ⚠️"
    echo "环境: $ENVIRONMENT"
    echo "操作: $operation"
    [[ -n "$target" ]] && echo "目标: $target"
    echo ""
    
    local timeout="${ROLLBACK_CONFIRM_TIMEOUT:-30}"
    echo "此操作将影响系统运行，请确认是否继续 (y/N)，$timeout 秒后自动取消:"
    
    local response
    if read -t "$timeout" -n 1 -r response; then
        echo ""
        if [[ "$response" =~ ^[Yy]$ ]]; then
            log "用户确认继续执行"
            return 0
        else
            log "用户取消操作"
            return 1
        fi
    else
        echo ""
        log_error "确认超时，操作已取消"
        return 1
    fi
}

# 创建回滚前备份
create_pre_rollback_backup() {
    if [[ "$BACKUP_BEFORE_ROLLBACK" != "true" ]]; then
        return 0
    fi
    
    log "创建回滚前备份..."
    
    local timestamp=$(date +%Y%m%d_%H%M%S)
    local backup_file="$BACKUP_DIR/pre_rollback_backup_${timestamp}.sql"
    
    # 获取数据库容器
    local db_container=$(docker-compose -f "$COMPOSE_FILE" ps -q postgres)
    
    if [[ -n "$db_container" ]]; then
        if docker exec "$db_container" pg_dumpall -c -U postgres > "$backup_file"; then
            gzip "$backup_file"
            log_success "回滚前备份完成: ${backup_file}.gz"
        else
            log_error "回滚前备份失败"
            return 1
        fi
    else
        log_warning "数据库容器未运行，跳过备份"
    fi
}

# 应用回滚
rollback_application() {
    local target_version="${1:-previous}"
    
    log "开始应用回滚..."
    
    if [[ "$target_version" == "previous" ]]; then
        # 回滚到上一个版本
        if [[ -f "$DEPLOYMENT_HISTORY_FILE" ]]; then
            local previous_deployment=$(jq -r --arg env "$ENVIRONMENT" '
            [.[] | select(.environment == $env)] | 
            sort_by(.timestamp) | reverse | .[1] // empty
            ' "$DEPLOYMENT_HISTORY_FILE")
            
            if [[ -n "$previous_deployment" && "$previous_deployment" != "null" ]]; then
                local backend_image=$(echo "$previous_deployment" | jq -r '.images.backend')
                local frontend_image=$(echo "$previous_deployment" | jq -r '.images.frontend')
                local version=$(echo "$previous_deployment" | jq -r '.version')
                
                log "回滚到版本: $version"
                log "后端镜像: $backend_image"
                log "前端镜像: $frontend_image"
                
                if [[ "$DRY_RUN" == "true" ]]; then
                    log "DRY RUN: 将回滚应用到版本 $version"
                    return 0
                fi
                
                # 更新镜像版本并重新部署
                export BACKEND_IMAGE="$backend_image"
                export FRONTEND_IMAGE="$frontend_image"
                
                docker-compose -f "$COMPOSE_FILE" pull
                docker-compose -f "$COMPOSE_FILE" up -d
                
                log_success "应用回滚完成"
                
            else
                log_error "未找到可回滚的版本"
                return 1
            fi
        else
            log_error "未找到部署历史记录"
            return 1
        fi
    else
        log_error "指定版本回滚功能待实现"
        return 1
    fi
}

# 数据库回滚
rollback_database() {
    local backup_timestamp="$1"
    
    log "开始数据库回滚..."
    
    local backup_file
    if [[ -n "$backup_timestamp" ]]; then
        backup_file="$BACKUP_DIR/immigration_db_backup_${backup_timestamp}.sql.gz"
    else
        # 使用最新备份
        backup_file=$(find "$BACKUP_DIR" -name "immigration_db_backup_*.sql.gz" -printf "%T@ %p\n" | sort -nr | head -1 | cut -d' ' -f2-)
    fi
    
    if [[ -z "$backup_file" || ! -f "$backup_file" ]]; then
        log_error "未找到备份文件: $backup_file"
        return 1
    fi
    
    log "使用备份文件: $backup_file"
    
    if [[ "$DRY_RUN" == "true" ]]; then
        log "DRY RUN: 将从 $backup_file 恢复数据库"
        return 0
    fi
    
    # 获取数据库容器
    local db_container=$(docker-compose -f "$COMPOSE_FILE" ps -q postgres)
    
    if [[ -z "$db_container" ]]; then
        log_error "数据库容器未运行"
        return 1
    fi
    
    # 停止应用服务以避免连接冲突
    log "停止应用服务..."
    docker-compose -f "$COMPOSE_FILE" stop backend frontend
    
    # 恢复数据库
    log "恢复数据库..."
    if gunzip -c "$backup_file" | docker exec -i "$db_container" psql -U postgres; then
        log_success "数据库回滚完成"
        
        # 重启应用服务
        log "重启应用服务..."
        docker-compose -f "$COMPOSE_FILE" start backend frontend
        
    else
        log_error "数据库回滚失败"
        
        # 尝试重启应用服务
        docker-compose -f "$COMPOSE_FILE" start backend frontend
        
        return 1
    fi
}

# 配置回滚
rollback_configuration() {
    local backup_timestamp="${1:-latest}"
    
    log "开始配置回滚..."
    
    local config_backup_dir="config-backups"
    local backup_file
    
    if [[ "$backup_timestamp" == "latest" ]]; then
        backup_file=$(find "$config_backup_dir" -name "config_backup_*.tar.gz" -printf "%T@ %p\n" 2>/dev/null | sort -nr | head -1 | cut -d' ' -f2-)
    else
        backup_file="$config_backup_dir/config_backup_${backup_timestamp}.tar.gz"
    fi
    
    if [[ -z "$backup_file" || ! -f "$backup_file" ]]; then
        log_error "未找到配置备份文件: $backup_file"
        return 1
    fi
    
    log "使用配置备份: $backup_file"
    
    if [[ "$DRY_RUN" == "true" ]]; then
        log "DRY RUN: 将从 $backup_file 恢复配置"
        return 0
    fi
    
    # 备份当前配置
    local current_backup="config-backups/config_pre_rollback_$(date +%Y%m%d_%H%M%S).tar.gz"
    mkdir -p "config-backups"
    
    tar -czf "$current_backup" \
        .env* \
        deployment/docker/*.yml \
        deployment/nginx/*.conf \
        2>/dev/null || log_warning "当前配置备份失败"
    
    # 恢复配置
    if tar -xzf "$backup_file"; then
        log_success "配置回滚完成"
        log_warning "请检查配置文件并重启服务"
    else
        log_error "配置回滚失败"
        return 1
    fi
}

# 完整回滚
rollback_full() {
    local target_version="$1"
    
    log "开始完整系统回滚..."
    
    if ! get_confirmation "完整系统回滚" "$target_version"; then
        log "回滚操作已取消"
        return 1
    fi
    
    # 创建回滚前备份
    create_pre_rollback_backup || {
        log_error "回滚前备份失败"
        return 1
    }
    
    # 数据库回滚
    log "步骤 1/2: 数据库回滚"
    rollback_database "$target_version" || {
        log_error "数据库回滚失败，停止完整回滚"
        return 1
    }
    
    # 应用回滚
    log "步骤 2/2: 应用回滚"
    rollback_application "$target_version" || {
        log_error "应用回滚失败"
        return 1
    }
    
    log_success "完整系统回滚完成"
}

# 验证回滚结果
verify_rollback() {
    log "验证回滚结果..."
    
    local health_check_url
    case "$ENVIRONMENT" in
        development)
            health_check_url="http://localhost:3001/health"
            ;;
        staging)
            health_check_url="https://staging.immigration-system.com/health"
            ;;
        production)
            health_check_url="https://api.immigration-system.com/health"
            ;;
        *)
            log_warning "无法确定健康检查URL，跳过验证"
            return 0
            ;;
    esac
    
    local attempts=0
    local max_attempts=30
    
    while [[ $attempts -lt $max_attempts ]]; do
        if curl -sf "$health_check_url" >/dev/null; then
            log_success "系统健康检查通过"
            return 0
        fi
        
        ((attempts++))
        sleep 5
    done
    
    log_error "健康检查失败，系统可能存在问题"
    return 1
}

# 清理回滚资源
cleanup_rollback() {
    log "清理回滚资源..."
    
    # 清理临时文件
    find . -name "*.tmp" -delete 2>/dev/null || true
    
    # 清理旧备份
    local retention_days="${BACKUP_RETENTION_DAYS:-30}"
    find "$BACKUP_DIR" -name "*.sql.gz" -mtime +$retention_days -delete 2>/dev/null || true
    find "config-backups" -name "*.tar.gz" -mtime +$retention_days -delete 2>/dev/null || true
    
    log "清理完成"
}

# 主函数
main() {
    # 解析参数
    FORCE=false
    DRY_RUN=false
    BACKUP_BEFORE_ROLLBACK=false
    LIST_ONLY=false
    TIMEOUT="$ROLLBACK_TIMEOUT"
    
    while [[ $# -gt 0 ]]; do
        case $1 in
            -h|--help)
                show_help
                exit 0
                ;;
            -v|--version)
                echo "$SCRIPT_NAME v$SCRIPT_VERSION"
                exit 0
                ;;
            -f|--force)
                FORCE=true
                shift
                ;;
            -l|--list)
                LIST_ONLY=true
                shift
                ;;
            --dry-run)
                DRY_RUN=true
                shift
                ;;
            --backup-before)
                BACKUP_BEFORE_ROLLBACK=true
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
    
    # 获取命令参数
    ROLLBACK_TYPE="${1:-app}"
    ENVIRONMENT_ARG="${2:-$DEFAULT_ENV}"
    TARGET="${3:-}"
    
    # 初始化环境
    init_rollback_environment "$ENVIRONMENT_ARG"
    
    # 如果只是列出回滚点
    if [[ "$LIST_ONLY" == "true" ]]; then
        list_rollback_points
        exit 0
    fi
    
    # 显示回滚信息
    log "=== $SCRIPT_NAME v$SCRIPT_VERSION ==="
    log "回滚类型: $ROLLBACK_TYPE"
    log "环境: $ENVIRONMENT"
    [[ -n "$TARGET" ]] && log "目标: $TARGET"
    [[ "$DRY_RUN" == "true" ]] && log "模式: 预览模式"
    
    # 执行回滚操作
    case "$ROLLBACK_TYPE" in
        app|application)
            if get_confirmation "应用回滚" "$TARGET"; then
                create_pre_rollback_backup
                rollback_application "$TARGET"
                verify_rollback
            fi
            ;;
        database|db)
            if get_confirmation "数据库回滚" "$TARGET"; then
                create_pre_rollback_backup
                rollback_database "$TARGET"
                verify_rollback
            fi
            ;;
        config|configuration)
            if get_confirmation "配置回滚" "$TARGET"; then
                rollback_configuration "$TARGET"
            fi
            ;;
        full|complete)
            rollback_full "$TARGET"
            verify_rollback
            ;;
        *)
            log_error "未知的回滚类型: $ROLLBACK_TYPE"
            show_help
            exit 1
            ;;
    esac
    
    # 清理
    cleanup_rollback
    
    log_success "回滚操作完成"
}

# 错误处理
trap 'log_error "回滚脚本执行出错，退出码: $?"' ERR

# 执行主函数
main "$@"