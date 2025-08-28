-- 审计日志系统数据库架构
-- Migration: 005_audit_logging_schema.sql

-- 主审计日志表
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    user_role VARCHAR(50) NOT NULL,
    action VARCHAR(100) NOT NULL,
    resource VARCHAR(100) NOT NULL,
    resource_id VARCHAR(255),
    table_name VARCHAR(100),
    record_id UUID,
    old_values JSONB,
    new_values JSONB,
    details JSONB,
    ip_address INET,
    user_agent TEXT,
    success BOOLEAN NOT NULL DEFAULT true,
    error_message TEXT,
    session_id VARCHAR(255),
    request_id VARCHAR(255),
    timestamp TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 表操作审计日志表 (专门记录表级别操作)
CREATE TABLE IF NOT EXISTS table_operation_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    table_name VARCHAR(100) NOT NULL,
    operation_type VARCHAR(20) NOT NULL CHECK (operation_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')),
    record_id UUID,
    primary_key_values JSONB,
    old_values JSONB,
    new_values JSONB,
    affected_columns TEXT[],
    row_count INTEGER DEFAULT 1,
    query_hash VARCHAR(64), -- 查询的hash，用于去重检测
    transaction_id BIGINT,
    ip_address INET,
    user_agent TEXT,
    session_id VARCHAR(255),
    timestamp TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 版本变更跟踪表
CREATE TABLE IF NOT EXISTS version_changes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    resource_type VARCHAR(100) NOT NULL, -- 'case', 'document', 'task', etc.
    resource_id UUID NOT NULL,
    version_number INTEGER NOT NULL,
    previous_version INTEGER,
    change_type VARCHAR(50) NOT NULL, -- 'create', 'update', 'delete', 'restore'
    changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    change_summary TEXT,
    field_changes JSONB, -- 具体字段变更详情
    snapshot_data JSONB, -- 完整数据快照
    change_reason VARCHAR(500),
    ip_address INET,
    session_id VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 用户操作记录表 (高级操作追踪)
CREATE TABLE IF NOT EXISTS user_operation_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    operation_category VARCHAR(100) NOT NULL, -- 'authentication', 'data_access', 'file_operation', 'system_config'
    operation_name VARCHAR(150) NOT NULL,
    operation_details JSONB,
    context_data JSONB, -- 操作上下文信息
    risk_level VARCHAR(20) DEFAULT 'LOW' CHECK (risk_level IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
    business_impact VARCHAR(500),
    compliance_tags TEXT[], -- 合规标签
    sensitive_data_accessed TEXT[], -- 访问的敏感数据字段
    duration_ms INTEGER, -- 操作持续时间（毫秒）
    ip_address INET,
    user_agent TEXT,
    session_id VARCHAR(255),
    request_id VARCHAR(255),
    success BOOLEAN NOT NULL DEFAULT true,
    error_code VARCHAR(50),
    error_message TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 审计完整性验证表
CREATE TABLE IF NOT EXISTS audit_integrity_checks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    check_type VARCHAR(50) NOT NULL, -- 'hash_chain', 'record_count', 'data_consistency'
    table_name VARCHAR(100),
    period_start TIMESTAMP WITH TIME ZONE NOT NULL,
    period_end TIMESTAMP WITH TIME ZONE NOT NULL,
    expected_hash VARCHAR(128),
    actual_hash VARCHAR(128),
    record_count INTEGER,
    consistency_status VARCHAR(20) DEFAULT 'PENDING' CHECK (consistency_status IN ('PENDING', 'VALID', 'INVALID', 'WARNING')),
    verification_details JSONB,
    verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
    verification_timestamp TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 系统配置变更日志表
CREATE TABLE IF NOT EXISTS system_config_changes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    config_key VARCHAR(200) NOT NULL,
    config_section VARCHAR(100),
    old_value TEXT,
    new_value TEXT,
    change_type VARCHAR(20) NOT NULL CHECK (change_type IN ('CREATE', 'UPDATE', 'DELETE')),
    changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    change_reason VARCHAR(500),
    approval_required BOOLEAN DEFAULT false,
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approval_timestamp TIMESTAMP WITH TIME ZONE,
    rollback_data JSONB,
    environment VARCHAR(20) DEFAULT 'production',
    ip_address INET,
    session_id VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 创建索引以提高查询性能
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_timestamp ON audit_logs(user_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_resource ON audit_logs(resource, resource_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON audit_logs(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_success ON audit_logs(success);

CREATE INDEX IF NOT EXISTS idx_table_operation_logs_table ON table_operation_logs(table_name, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_table_operation_logs_user ON table_operation_logs(user_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_table_operation_logs_operation ON table_operation_logs(operation_type);
CREATE INDEX IF NOT EXISTS idx_table_operation_logs_record ON table_operation_logs(table_name, record_id);

CREATE INDEX IF NOT EXISTS idx_version_changes_resource ON version_changes(resource_type, resource_id, version_number DESC);
CREATE INDEX IF NOT EXISTS idx_version_changes_user ON version_changes(changed_by, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_operation_logs_user ON user_operation_logs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_operation_logs_category ON user_operation_logs(operation_category);
CREATE INDEX IF NOT EXISTS idx_user_operation_logs_risk ON user_operation_logs(risk_level);

CREATE INDEX IF NOT EXISTS idx_audit_integrity_table ON audit_integrity_checks(table_name, period_start, period_end);
CREATE INDEX IF NOT EXISTS idx_audit_integrity_status ON audit_integrity_checks(consistency_status);

CREATE INDEX IF NOT EXISTS idx_system_config_key ON system_config_changes(config_key, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_system_config_user ON system_config_changes(changed_by, created_at DESC);

-- 创建触发器函数用于自动审计
CREATE OR REPLACE FUNCTION audit_trigger_function() 
RETURNS TRIGGER AS $$
DECLARE
    user_id_val UUID;
    session_id_val VARCHAR(255);
    ip_address_val INET;
BEGIN
    -- 从应用上下文获取用户信息（通过设置的会话变量）
    user_id_val := current_setting('audit.user_id', true)::UUID;
    session_id_val := current_setting('audit.session_id', true);
    ip_address_val := current_setting('audit.ip_address', true)::INET;
    
    IF TG_OP = 'INSERT' THEN
        INSERT INTO table_operation_logs (
            user_id, table_name, operation_type, record_id, 
            new_values, row_count, timestamp
        ) VALUES (
            user_id_val, TG_TABLE_NAME, TG_OP, NEW.id,
            to_jsonb(NEW), 1, CURRENT_TIMESTAMP
        );
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        INSERT INTO table_operation_logs (
            user_id, table_name, operation_type, record_id,
            old_values, new_values, row_count, timestamp
        ) VALUES (
            user_id_val, TG_TABLE_NAME, TG_OP, NEW.id,
            to_jsonb(OLD), to_jsonb(NEW), 1, CURRENT_TIMESTAMP
        );
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        INSERT INTO table_operation_logs (
            user_id, table_name, operation_type, record_id,
            old_values, row_count, timestamp
        ) VALUES (
            user_id_val, TG_TABLE_NAME, TG_OP, OLD.id,
            to_jsonb(OLD), 1, CURRENT_TIMESTAMP
        );
        RETURN OLD;
    END IF;
    
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- 为主要业务表创建审计触发器
DO $$
DECLARE
    target_table_name TEXT;
    tables_to_audit TEXT[] := ARRAY['users', 'cases', 'tasks', 'documents', 'customer_profiles', 'review_tasks', 'annotations'];
BEGIN
    FOREACH target_table_name IN ARRAY tables_to_audit
    LOOP
        -- 检查表是否存在
        IF EXISTS (SELECT 1 FROM information_schema.tables t WHERE t.table_name = target_table_name AND t.table_schema = 'public') THEN
            -- 删除已存在的触发器（如果有）
            EXECUTE 'DROP TRIGGER IF EXISTS audit_trigger_' || target_table_name || ' ON ' || target_table_name;
            
            -- 创建新的审计触发器
            EXECUTE 'CREATE TRIGGER audit_trigger_' || target_table_name || 
                    ' AFTER INSERT OR UPDATE OR DELETE ON ' || target_table_name ||
                    ' FOR EACH ROW EXECUTE FUNCTION audit_trigger_function()';
        END IF;
    END LOOP;
END $$;

-- 创建审计完整性验证函数
CREATE OR REPLACE FUNCTION verify_audit_integrity(
    p_table_name VARCHAR(100),
    p_start_time TIMESTAMP WITH TIME ZONE,
    p_end_time TIMESTAMP WITH TIME ZONE
) RETURNS TABLE (
    is_valid BOOLEAN,
    expected_count INTEGER,
    actual_count INTEGER,
    hash_check BOOLEAN,
    details JSONB
) AS $$
DECLARE
    expected_cnt INTEGER;
    actual_cnt INTEGER;
    hash_valid BOOLEAN := true;
    result_details JSONB;
BEGIN
    -- 计算期望的记录数量（基于业务表的变更）
    SELECT COUNT(*)::INTEGER INTO expected_cnt
    FROM table_operation_logs
    WHERE table_name = p_table_name
    AND timestamp BETWEEN p_start_time AND p_end_time;
    
    -- 计算实际的审计记录数量
    SELECT COUNT(*)::INTEGER INTO actual_cnt
    FROM audit_logs
    WHERE resource = p_table_name
    AND timestamp BETWEEN p_start_time AND p_end_time;
    
    -- 构建详情JSON
    result_details := jsonb_build_object(
        'table_name', p_table_name,
        'period_start', p_start_time,
        'period_end', p_end_time,
        'expected_records', expected_cnt,
        'actual_records', actual_cnt,
        'discrepancy', expected_cnt - actual_cnt,
        'check_timestamp', CURRENT_TIMESTAMP
    );
    
    RETURN QUERY SELECT 
        (expected_cnt = actual_cnt) AS is_valid,
        expected_cnt,
        actual_cnt,
        hash_valid,
        result_details;
END;
$$ LANGUAGE plpgsql;

-- 创建用于设置审计上下文的函数
CREATE OR REPLACE FUNCTION set_audit_context(
    p_user_id UUID,
    p_session_id VARCHAR(255) DEFAULT NULL,
    p_ip_address INET DEFAULT NULL
) RETURNS VOID AS $$
BEGIN
    PERFORM set_config('audit.user_id', p_user_id::TEXT, false);
    
    IF p_session_id IS NOT NULL THEN
        PERFORM set_config('audit.session_id', p_session_id, false);
    END IF;
    
    IF p_ip_address IS NOT NULL THEN
        PERFORM set_config('audit.ip_address', p_ip_address::TEXT, false);
    END IF;
END;
$$ LANGUAGE plpgsql;

-- 权限设置
GRANT SELECT, INSERT ON audit_logs TO public;
GRANT SELECT, INSERT ON table_operation_logs TO public;
GRANT SELECT, INSERT ON version_changes TO public;
GRANT SELECT, INSERT ON user_operation_logs TO public;
GRANT SELECT, INSERT, UPDATE ON audit_integrity_checks TO public;
GRANT SELECT, INSERT ON system_config_changes TO public;

-- 创建审计管理视图
CREATE VIEW audit_summary AS
SELECT 
    DATE(timestamp) as audit_date,
    resource,
    action,
    COUNT(*) as operation_count,
    COUNT(DISTINCT user_id) as unique_users,
    SUM(CASE WHEN success THEN 1 ELSE 0 END) as success_count,
    SUM(CASE WHEN success THEN 0 ELSE 1 END) as failure_count
FROM audit_logs 
WHERE timestamp >= CURRENT_DATE - INTERVAL '30 days'
GROUP BY DATE(timestamp), resource, action
ORDER BY audit_date DESC, operation_count DESC;

-- 用户活动摘要视图
CREATE VIEW user_activity_summary AS
SELECT 
    u.id as user_id,
    u.email,
    u.role,
    COUNT(al.id) as total_operations,
    COUNT(DISTINCT DATE(al.timestamp)) as active_days,
    MAX(al.timestamp) as last_activity,
    SUM(CASE WHEN al.success THEN 1 ELSE 0 END) as successful_operations,
    SUM(CASE WHEN al.success THEN 0 ELSE 1 END) as failed_operations,
    COUNT(DISTINCT al.resource) as resources_accessed
FROM users u
LEFT JOIN audit_logs al ON u.id = al.user_id
WHERE al.timestamp >= CURRENT_DATE - INTERVAL '30 days'
GROUP BY u.id, u.email, u.role
ORDER BY total_operations DESC;

COMMENT ON TABLE audit_logs IS '主审计日志表，记录所有系统操作';
COMMENT ON TABLE table_operation_logs IS '表操作审计日志，记录数据库表级别的所有变更';
COMMENT ON TABLE version_changes IS '版本变更跟踪表，记录资源的版本变化历史';
COMMENT ON TABLE user_operation_logs IS '用户操作记录表，记录用户的高级业务操作';
COMMENT ON TABLE audit_integrity_checks IS '审计完整性验证表，确保审计数据的完整性和一致性';
COMMENT ON TABLE system_config_changes IS '系统配置变更日志表，记录系统配置的所有变更';