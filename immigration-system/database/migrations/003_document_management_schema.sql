-- 第三阶段：文档管理与协作系统数据库架构
-- 文档存储基础设施优化

-- 1. 文档主表（优化版）
CREATE TABLE IF NOT EXISTS documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    case_id UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    uploaded_by UUID NOT NULL REFERENCES users(id) ON DELETE SET NULL,
    document_type VARCHAR(100) NOT NULL,
    document_category VARCHAR(50) NOT NULL CHECK (document_category IN (
        'identity', 'education', 'employment', 'financial', 'medical', 
        'legal', 'government_form', 'supporting', 'other'
    )),
    file_name VARCHAR(255) NOT NULL,
    original_file_name VARCHAR(255) NOT NULL,
    file_path VARCHAR(500) NOT NULL,
    file_size BIGINT NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    file_hash VARCHAR(64) NOT NULL, -- SHA-256哈希值，用于完整性校验和重复文件检测
    status VARCHAR(20) NOT NULL CHECK (status IN (
        'uploaded', 'virus_scanning', 'scan_failed', 'under_review', 
        'approved', 'rejected', 'needs_revision', 'archived'
    )) DEFAULT 'uploaded',
    version INTEGER NOT NULL DEFAULT 1,
    parent_document_id UUID REFERENCES documents(id) ON DELETE SET NULL, -- 版本控制
    is_current_version BOOLEAN NOT NULL DEFAULT true,
    
    -- 元数据字段
    metadata JSONB DEFAULT '{}', -- 存储文档元数据（OCR结果、文件属性等）
    ocr_extracted_text TEXT, -- OCR提取的文字内容，用于全文搜索
    language VARCHAR(10), -- 文档语言
    page_count INTEGER, -- PDF页数
    
    -- 安全和审计字段
    is_sensitive BOOLEAN NOT NULL DEFAULT false, -- 是否为敏感文档
    encryption_key VARCHAR(255), -- 加密密钥（如果启用加密）
    access_level VARCHAR(20) DEFAULT 'normal' CHECK (access_level IN ('normal', 'confidential', 'restricted')),
    
    -- 业务字段
    expiry_date DATE, -- 文档过期日期（如护照、签证等）
    is_required BOOLEAN NOT NULL DEFAULT false, -- 是否为必需文档
    priority VARCHAR(10) DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
    
    -- 审核相关
    reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMP,
    review_notes TEXT,
    
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. 文档版本控制表
CREATE TABLE IF NOT EXISTS document_versions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    version_number INTEGER NOT NULL,
    file_path VARCHAR(500) NOT NULL,
    file_size BIGINT NOT NULL,
    file_hash VARCHAR(64) NOT NULL,
    uploaded_by UUID NOT NULL REFERENCES users(id) ON DELETE SET NULL,
    change_summary TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. 文档访问日志表（审计跟踪）
CREATE TABLE IF NOT EXISTS document_access_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    access_type VARCHAR(20) NOT NULL CHECK (access_type IN (
        'view', 'download', 'upload', 'update', 'delete', 'share'
    )),
    ip_address INET,
    user_agent TEXT,
    success BOOLEAN NOT NULL DEFAULT true,
    error_message TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 4. 文档模板表
CREATE TABLE IF NOT EXISTS document_templates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    description TEXT,
    case_type VARCHAR(20) REFERENCES case_type_configs(case_type),
    document_category VARCHAR(50) NOT NULL,
    is_required BOOLEAN NOT NULL DEFAULT false,
    template_fields JSONB DEFAULT '{}', -- 模板字段定义
    validation_rules JSONB DEFAULT '{}', -- 验证规则
    display_order INTEGER DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 5. 文档审核任务表
CREATE TABLE IF NOT EXISTS document_review_tasks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    case_id UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    assigned_to UUID NOT NULL REFERENCES users(id) ON DELETE SET NULL,
    assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
    task_type VARCHAR(20) NOT NULL CHECK (task_type IN (
        'initial_review', 'quality_check', 'final_approval', 'revision_review'
    )),
    priority VARCHAR(10) DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
    status VARCHAR(15) NOT NULL CHECK (status IN (
        'pending', 'in_progress', 'completed', 'cancelled'
    )) DEFAULT 'pending',
    due_date TIMESTAMP,
    completed_at TIMESTAMP,
    review_result VARCHAR(20) CHECK (review_result IN (
        'approved', 'rejected', 'needs_revision', 'requires_clarification'
    )),
    review_comments TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 6. 批注系统表
CREATE TABLE IF NOT EXISTS document_annotations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    review_task_id UUID REFERENCES document_review_tasks(id) ON DELETE SET NULL,
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE SET NULL,
    annotation_type VARCHAR(20) NOT NULL CHECK (annotation_type IN (
        'required', 'suggestion', 'question', 'resolved', 'info'
    )),
    severity VARCHAR(10) DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    
    -- 位置信息（用于定位批注）
    page_number INTEGER, -- PDF页码
    position_x DECIMAL(10,6), -- X坐标（相对位置）
    position_y DECIMAL(10,6), -- Y坐标（相对位置）
    selection_text TEXT, -- 被选中的文本
    
    -- 批注内容
    title VARCHAR(255),
    content TEXT NOT NULL,
    suggested_text TEXT, -- 建议修改的文本
    
    -- 状态管理
    status VARCHAR(15) NOT NULL CHECK (status IN (
        'active', 'resolved', 'disputed', 'cancelled'
    )) DEFAULT 'active',
    resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    resolved_at TIMESTAMP,
    resolution_comment TEXT,
    
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 7. 协作会话表（WebSocket会话管理）
CREATE TABLE IF NOT EXISTS collaboration_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    case_id UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    session_name VARCHAR(255) NOT NULL,
    primary_reviewer UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    secondary_reviewer UUID REFERENCES users(id) ON DELETE SET NULL,
    
    status VARCHAR(15) NOT NULL CHECK (status IN (
        'active', 'completed', 'suspended', 'cancelled'
    )) DEFAULT 'active',
    
    session_data JSONB DEFAULT '{}', -- 存储会话状态数据
    started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    ended_at TIMESTAMP,
    
    -- 锁定机制
    locked_fields JSONB DEFAULT '[]', -- 当前被锁定的字段
    last_sync_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 8. 字段锁定表（防止并发编辑冲突）
CREATE TABLE IF NOT EXISTS field_locks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID NOT NULL REFERENCES collaboration_sessions(id) ON DELETE CASCADE,
    field_path VARCHAR(500) NOT NULL, -- 字段路径标识符
    locked_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lock_type VARCHAR(20) DEFAULT 'edit' CHECK (lock_type IN ('edit', 'review')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP NOT NULL DEFAULT (CURRENT_TIMESTAMP + INTERVAL '30 minutes')
);

-- =====================================
-- 索引优化 - 提升查询性能
-- =====================================

-- 文档主表索引
CREATE INDEX idx_documents_case_id ON documents(case_id);
CREATE INDEX idx_documents_uploaded_by ON documents(uploaded_by);
CREATE INDEX idx_documents_document_type ON documents(document_type);
CREATE INDEX idx_documents_document_category ON documents(document_category);
CREATE INDEX idx_documents_status ON documents(status);
CREATE INDEX idx_documents_file_hash ON documents(file_hash);
CREATE INDEX idx_documents_parent_document_id ON documents(parent_document_id);
CREATE INDEX idx_documents_is_current_version ON documents(is_current_version);
CREATE INDEX idx_documents_created_at ON documents(created_at);
CREATE INDEX idx_documents_expiry_date ON documents(expiry_date) WHERE expiry_date IS NOT NULL;

-- 复合索引（优化常见查询）
CREATE INDEX idx_documents_case_category ON documents(case_id, document_category);
CREATE INDEX idx_documents_case_status ON documents(case_id, status);
CREATE INDEX idx_documents_type_status ON documents(document_type, status);
CREATE INDEX idx_documents_current_version ON documents(parent_document_id, is_current_version) 
    WHERE parent_document_id IS NOT NULL;

-- 全文搜索索引
CREATE INDEX idx_documents_ocr_text_gin ON documents USING gin(to_tsvector('english', COALESCE(ocr_extracted_text, '')));
CREATE INDEX idx_documents_filename_gin ON documents USING gin(to_tsvector('english', original_file_name));

-- 文档版本表索引
CREATE INDEX idx_document_versions_document_id ON document_versions(document_id);
CREATE INDEX idx_document_versions_version_number ON document_versions(document_id, version_number);
CREATE INDEX idx_document_versions_created_at ON document_versions(created_at);

-- 访问日志表索引
CREATE INDEX idx_document_access_logs_document_id ON document_access_logs(document_id);
CREATE INDEX idx_document_access_logs_user_id ON document_access_logs(user_id);
CREATE INDEX idx_document_access_logs_access_type ON document_access_logs(access_type);
CREATE INDEX idx_document_access_logs_created_at ON document_access_logs(created_at);
CREATE INDEX idx_document_access_logs_user_time ON document_access_logs(user_id, created_at);

-- 模板表索引
CREATE INDEX idx_document_templates_case_type ON document_templates(case_type);
CREATE INDEX idx_document_templates_category ON document_templates(document_category);
CREATE INDEX idx_document_templates_active ON document_templates(is_active);
CREATE INDEX idx_document_templates_order ON document_templates(case_type, display_order);

-- 审核任务表索引
CREATE INDEX idx_document_review_tasks_document_id ON document_review_tasks(document_id);
CREATE INDEX idx_document_review_tasks_case_id ON document_review_tasks(case_id);
CREATE INDEX idx_document_review_tasks_assigned_to ON document_review_tasks(assigned_to);
CREATE INDEX idx_document_review_tasks_status ON document_review_tasks(status);
CREATE INDEX idx_document_review_tasks_due_date ON document_review_tasks(due_date);
CREATE INDEX idx_document_review_tasks_assignee_status ON document_review_tasks(assigned_to, status);

-- 批注表索引
CREATE INDEX idx_document_annotations_document_id ON document_annotations(document_id);
CREATE INDEX idx_document_annotations_review_task_id ON document_annotations(review_task_id);
CREATE INDEX idx_document_annotations_created_by ON document_annotations(created_by);
CREATE INDEX idx_document_annotations_type ON document_annotations(annotation_type);
CREATE INDEX idx_document_annotations_status ON document_annotations(status);
CREATE INDEX idx_document_annotations_severity ON document_annotations(severity);
CREATE INDEX idx_document_annotations_page ON document_annotations(document_id, page_number);

-- 协作会话表索引
CREATE INDEX idx_collaboration_sessions_document_id ON collaboration_sessions(document_id);
CREATE INDEX idx_collaboration_sessions_case_id ON collaboration_sessions(case_id);
CREATE INDEX idx_collaboration_sessions_primary_reviewer ON collaboration_sessions(primary_reviewer);
CREATE INDEX idx_collaboration_sessions_status ON collaboration_sessions(status);
CREATE INDEX idx_collaboration_sessions_started_at ON collaboration_sessions(started_at);

-- 字段锁定表索引
CREATE INDEX idx_field_locks_session_id ON field_locks(session_id);
CREATE INDEX idx_field_locks_field_path ON field_locks(field_path);
CREATE INDEX idx_field_locks_locked_by ON field_locks(locked_by);
CREATE INDEX idx_field_locks_expires_at ON field_locks(expires_at);

-- =====================================
-- 触发器 - 自动化业务逻辑
-- =====================================

-- 为新增表添加更新时间触发器
CREATE TRIGGER update_documents_updated_at 
    BEFORE UPDATE ON documents
    FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

CREATE TRIGGER update_document_templates_updated_at 
    BEFORE UPDATE ON document_templates
    FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

CREATE TRIGGER update_document_review_tasks_updated_at 
    BEFORE UPDATE ON document_review_tasks
    FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

CREATE TRIGGER update_document_annotations_updated_at 
    BEFORE UPDATE ON document_annotations
    FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

-- 文档版本控制触发器
CREATE OR REPLACE FUNCTION handle_document_version()
RETURNS TRIGGER AS $$
BEGIN
    -- 当文件内容发生变化时，创建新版本
    IF OLD.file_hash IS DISTINCT FROM NEW.file_hash THEN
        -- 将旧版本标记为非当前版本
        UPDATE documents 
        SET is_current_version = false 
        WHERE parent_document_id = NEW.id OR id = NEW.id;
        
        -- 确保新版本是当前版本
        NEW.is_current_version = true;
        NEW.version = COALESCE(NEW.version, 1) + 1;
        
        -- 记录版本历史
        INSERT INTO document_versions (
            document_id, version_number, file_path, file_size, 
            file_hash, uploaded_by, change_summary
        ) VALUES (
            NEW.id, NEW.version, NEW.file_path, NEW.file_size,
            NEW.file_hash, NEW.uploaded_by, 'File content updated'
        );
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER document_version_control
    BEFORE UPDATE ON documents
    FOR EACH ROW
    WHEN (OLD.file_hash IS DISTINCT FROM NEW.file_hash)
    EXECUTE FUNCTION handle_document_version();

-- 文档状态变更时自动创建审核任务
CREATE OR REPLACE FUNCTION auto_create_review_task()
RETURNS TRIGGER AS $$
BEGIN
    -- 当文档状态变为需要审核时，自动创建审核任务
    IF NEW.status = 'under_review' AND (OLD.status IS NULL OR OLD.status != 'under_review') THEN
        INSERT INTO document_review_tasks (
            document_id, case_id, assigned_to, task_type, priority
        )
        SELECT 
            NEW.id, 
            NEW.case_id,
            -- 简单的负载均衡分配：选择当前任务最少的处理员
            (SELECT id FROM users 
             WHERE role = 'document_processor' AND status = 'active'
             ORDER BY (
                 SELECT COUNT(*) FROM document_review_tasks 
                 WHERE assigned_to = users.id AND status IN ('pending', 'in_progress')
             ) ASC
             LIMIT 1),
            'initial_review',
            NEW.priority;
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER auto_create_document_review_task
    AFTER UPDATE ON documents
    FOR EACH ROW
    EXECUTE FUNCTION auto_create_review_task();

-- 自动清理过期的字段锁定
CREATE OR REPLACE FUNCTION cleanup_expired_field_locks()
RETURNS void AS $$
BEGIN
    DELETE FROM field_locks WHERE expires_at < CURRENT_TIMESTAMP;
END;
$$ LANGUAGE plpgsql;

-- 每分钟执行一次清理（需要配置定时任务或使用pg_cron扩展）
-- SELECT cron.schedule('cleanup-field-locks', '* * * * *', 'SELECT cleanup_expired_field_locks();');

-- =====================================
-- 统计视图 - 文档管理分析
-- =====================================

-- 文档统计视图
CREATE VIEW document_statistics AS
SELECT
    d.document_category,
    d.status,
    d.document_type,
    COUNT(*) as document_count,
    AVG(d.file_size) as avg_file_size,
    COUNT(CASE WHEN d.expiry_date IS NOT NULL AND d.expiry_date < CURRENT_DATE THEN 1 END) as expired_count,
    COUNT(CASE WHEN d.is_required AND d.status NOT IN ('approved') THEN 1 END) as missing_required_count
FROM documents d
GROUP BY d.document_category, d.status, d.document_type
ORDER BY d.document_category, d.status;

-- 审核任务统计视图
CREATE VIEW review_task_statistics AS
SELECT
    rt.task_type,
    rt.status,
    rt.priority,
    COUNT(*) as task_count,
    AVG(EXTRACT(EPOCH FROM (COALESCE(rt.completed_at, CURRENT_TIMESTAMP) - rt.created_at)) / 3600) as avg_completion_hours,
    COUNT(CASE WHEN rt.due_date IS NOT NULL AND rt.due_date < CURRENT_TIMESTAMP AND rt.status NOT IN ('completed', 'cancelled') THEN 1 END) as overdue_count
FROM document_review_tasks rt
GROUP BY rt.task_type, rt.status, rt.priority
ORDER BY rt.task_type, rt.status;

-- 批注统计视图
CREATE VIEW annotation_statistics AS
SELECT
    da.annotation_type,
    da.severity,
    da.status,
    COUNT(*) as annotation_count,
    AVG(EXTRACT(EPOCH FROM (COALESCE(da.resolved_at, CURRENT_TIMESTAMP) - da.created_at)) / 86400) as avg_resolution_days
FROM document_annotations da
GROUP BY da.annotation_type, da.severity, da.status
ORDER BY da.annotation_type, da.severity;

-- =====================================
-- 函数 - 业务逻辑支持
-- =====================================

-- 获取文档完整版本历史
CREATE OR REPLACE FUNCTION get_document_version_history(document_id_param UUID)
RETURNS TABLE (
    version_number INTEGER,
    file_path VARCHAR,
    file_size BIGINT,
    uploaded_by VARCHAR,
    created_at TIMESTAMP,
    change_summary TEXT
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        dv.version_number,
        dv.file_path,
        dv.file_size,
        u.email as uploaded_by,
        dv.created_at,
        dv.change_summary
    FROM document_versions dv
    JOIN users u ON dv.uploaded_by = u.id
    WHERE dv.document_id = document_id_param
    ORDER BY dv.version_number DESC;
END;
$$ LANGUAGE plpgsql;

-- 检查文档重复（基于文件哈希）
CREATE OR REPLACE FUNCTION check_duplicate_document(file_hash_param VARCHAR)
RETURNS TABLE (
    document_id UUID,
    case_id UUID,
    file_name VARCHAR,
    created_at TIMESTAMP
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        d.id as document_id,
        d.case_id,
        d.original_file_name as file_name,
        d.created_at
    FROM documents d
    WHERE d.file_hash = file_hash_param
    AND d.status != 'archived'
    ORDER BY d.created_at DESC;
END;
$$ LANGUAGE plpgsql;

-- 获取案件文档完整性报告
CREATE OR REPLACE FUNCTION get_case_document_completeness(case_id_param UUID)
RETURNS TABLE (
    case_type VARCHAR,
    required_documents BIGINT,
    uploaded_documents BIGINT,
    approved_documents BIGINT,
    completion_percentage DECIMAL
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        c.case_type,
        COUNT(dt.*) as required_documents,
        COUNT(d.*) as uploaded_documents,
        COUNT(CASE WHEN d.status = 'approved' THEN 1 END) as approved_documents,
        CASE 
            WHEN COUNT(dt.*) = 0 THEN 0.0
            ELSE ROUND((COUNT(CASE WHEN d.status = 'approved' THEN 1 END) * 100.0 / COUNT(dt.*)), 2)
        END as completion_percentage
    FROM cases c
    LEFT JOIN document_templates dt ON dt.case_type = c.case_type AND dt.is_required = true AND dt.is_active = true
    LEFT JOIN documents d ON d.case_id = c.id AND d.document_type = dt.name AND d.is_current_version = true
    WHERE c.id = case_id_param
    GROUP BY c.case_type, c.id;
END;
$$ LANGUAGE plpgsql;

-- =====================================
-- 初始化数据
-- =====================================

-- 首先创建系统用户用于模板创建
INSERT INTO users (email, role, status) VALUES ('system@immigration.local', 'admin', 'active')
ON CONFLICT (email) DO NOTHING;

-- 插入文档模板配置（基于不同案件类型的常见文档需求）
INSERT INTO document_templates (name, description, case_type, document_category, is_required, display_order, created_by) VALUES
-- 学习许可文档模板
('Passport Copy', 'Valid passport biographical pages', 'study_permit', 'identity', true, 1, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Letter of Acceptance', 'Official acceptance letter from designated learning institution', 'study_permit', 'education', true, 2, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Proof of Financial Support', 'Bank statements or financial guarantee', 'study_permit', 'financial', true, 3, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Academic Transcripts', 'Official academic records', 'study_permit', 'education', true, 4, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Language Test Results', 'IELTS/TOEFL test results', 'study_permit', 'education', false, 5, (SELECT id FROM users WHERE email = 'system@immigration.local')),

-- 工作许可文档模板
('Job Offer Letter', 'Valid job offer from Canadian employer', 'work_permit', 'employment', true, 1, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('LMIA Document', 'Labour Market Impact Assessment', 'work_permit', 'employment', true, 2, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Employment Contract', 'Signed employment agreement', 'work_permit', 'employment', true, 3, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Resume/CV', 'Current curriculum vitae', 'work_permit', 'employment', false, 4, (SELECT id FROM users WHERE email = 'system@immigration.local')),

-- 技术移民文档模板
('Educational Credential Assessment', 'ECA report from designated organization', 'pr_skilled', 'education', true, 1, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Work Experience Letters', 'Employment reference letters', 'pr_skilled', 'employment', true, 2, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Language Test Results', 'IELTS/CELPIP/TEF test results', 'pr_skilled', 'education', true, 3, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Police Certificates', 'Criminal background checks', 'pr_skilled', 'legal', true, 4, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Medical Examination', 'Immigration medical exam results', 'pr_skilled', 'medical', true, 5, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Proof of Funds', 'Evidence of settlement funds', 'pr_skilled', 'financial', true, 6, (SELECT id FROM users WHERE email = 'system@immigration.local')),

-- 家庭团聚移民文档模板
('Relationship Proof', 'Marriage certificate or relationship evidence', 'pr_family', 'legal', true, 1, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Sponsorship Agreement', 'Signed sponsorship undertaking', 'pr_family', 'legal', true, 2, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Sponsor Financial Documents', 'Sponsor income and tax documents', 'pr_family', 'financial', true, 3, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Birth Certificate', 'Official birth certificate', 'pr_family', 'identity', true, 4, (SELECT id FROM users WHERE email = 'system@immigration.local')),

-- 公民申请文档模板
('Permanent Resident Card', 'Current PR card or Record of Landing', 'citizenship', 'identity', true, 1, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Tax Documents', 'Notice of Assessment for required years', 'citizenship', 'financial', true, 2, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Language Evidence', 'Proof of language ability', 'citizenship', 'education', true, 3, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Travel Documents', 'Passport and travel history', 'citizenship', 'identity', true, 4, (SELECT id FROM users WHERE email = 'system@immigration.local'));

-- 创建文档分类配置（更新现有记录）
INSERT INTO case_type_configs (case_type, base_priority_weight, estimated_total_hours, auto_create_tasks) VALUES
('study_permit', 1.0, 30, ARRAY['document_collection', 'document_review', 'quality_check']),
('work_permit', 1.2, 25, ARRAY['document_collection', 'document_review', 'final_approval']),
('pr_skilled', 2.0, 80, ARRAY['document_collection', 'document_review', 'quality_check', 'final_approval']),
('pr_experience', 1.8, 60, ARRAY['document_collection', 'document_review', 'quality_check', 'final_approval']),
('pr_family', 1.5, 50, ARRAY['document_collection', 'document_review', 'quality_check', 'final_approval']),
('citizenship', 1.3, 40, ARRAY['document_collection', 'document_review', 'final_approval'])
ON CONFLICT (case_type) DO UPDATE SET
    auto_create_tasks = EXCLUDED.auto_create_tasks;

-- 权限说明：
-- 本架构遵循最小权限原则，通过以下机制确保数据安全：
-- 1. 所有表都有适当的外键约束和级联删除策略
-- 2. 敏感文档通过access_level字段进行分级管理
-- 3. 完整的审计跟踪通过document_access_logs实现
-- 4. 文件完整性通过SHA-256哈希值验证
-- 5. 协作锁定机制防止并发编辑冲突
-- 6. 自动化触发器确保业务逻辑一致性