-- 第六阶段：IRCC表格系统数据库优化
-- 创建表格管理系统表结构和优化索引

-- 1. IRCC表格主表
CREATE TABLE IF NOT EXISTS forms (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    case_id UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE SET NULL,
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    
    -- 表格基本信息
    form_name VARCHAR(100) NOT NULL,
    form_type VARCHAR(50) NOT NULL CHECK (form_type IN (
        'IMM0008', 'IMM1344', 'IMM5669', 'IMM5406', 'IMM5562',
        'work_permit', 'study_permit', 'visitor_visa', 'express_entry',
        'family_sponsorship', 'business_immigration', 'refugee_claim',
        'citizenship', 'custom_form'
    )),
    form_version VARCHAR(50),
    
    -- 状态管理
    status VARCHAR(20) NOT NULL CHECK (status IN (
        'draft', 'in_progress', 'pending_validation', 'validation_failed',
        'validated', 'finalized', 'submitted', 'approved', 'rejected'
    )) DEFAULT 'draft',
    priority VARCHAR(10) NOT NULL CHECK (priority IN ('low', 'normal', 'high', 'urgent')) DEFAULT 'normal',
    
    -- 表格数据存储
    form_data JSONB DEFAULT '{}',
    template_config JSONB DEFAULT '{}',
    field_metadata JSONB DEFAULT '{}',
    
    -- 验证相关
    validation_status VARCHAR(10) NOT NULL CHECK (validation_status IN (
        'pending', 'valid', 'invalid', 'warning'
    )) DEFAULT 'pending',
    validation_errors JSONB DEFAULT '[]',
    last_validated_at TIMESTAMP,
    validated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    
    -- 进度追踪
    completion_percentage INTEGER DEFAULT 0 CHECK (completion_percentage >= 0 AND completion_percentage <= 100),
    required_fields_filled INTEGER DEFAULT 0,
    total_required_fields INTEGER DEFAULT 0,
    
    -- 业务字段
    due_date DATE,
    submitted_at TIMESTAMP,
    submitted_by UUID REFERENCES users(id) ON DELETE SET NULL,
    finalized_at TIMESTAMP,
    finalized_by UUID REFERENCES users(id) ON DELETE SET NULL,
    
    -- 协作相关
    collaborators JSONB DEFAULT '[]',
    is_locked BOOLEAN DEFAULT false,
    locked_by UUID REFERENCES users(id) ON DELETE SET NULL,
    locked_at TIMESTAMP,
    
    -- 版本控制
    version INTEGER DEFAULT 1,
    parent_form_id UUID REFERENCES forms(id) ON DELETE SET NULL,
    is_current_version BOOLEAN DEFAULT true,
    revision_history JSONB DEFAULT '[]',
    
    -- 备注和说明
    notes TEXT,
    internal_notes TEXT,
    
    -- AI处理相关
    ai_processed BOOLEAN DEFAULT false,
    ai_processed_at TIMESTAMP,
    ai_suggestions JSONB DEFAULT '{}',
    ai_confidence_score DECIMAL(3,2),
    
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Note: 批注功能已通过现有的 document_annotations 表实现
-- 表格特定的批注将关联到表格相关的文档记录

-- =====================================
-- 索引优化 - 表格数据表结构优化
-- =====================================

-- 表格主表性能优化索引
CREATE INDEX IF NOT EXISTS idx_forms_case_id ON forms(case_id);
CREATE INDEX IF NOT EXISTS idx_forms_status ON forms(status);
CREATE INDEX IF NOT EXISTS idx_forms_form_type ON forms(form_type);
CREATE INDEX IF NOT EXISTS idx_forms_created_by ON forms(created_by);
CREATE INDEX IF NOT EXISTS idx_forms_assigned_to ON forms(assigned_to);
CREATE INDEX IF NOT EXISTS idx_forms_validation_status ON forms(validation_status);
CREATE INDEX IF NOT EXISTS idx_forms_priority ON forms(priority);
CREATE INDEX IF NOT EXISTS idx_forms_is_current_version ON forms(is_current_version);
CREATE INDEX IF NOT EXISTS idx_forms_parent_form_id ON forms(parent_form_id);
CREATE INDEX IF NOT EXISTS idx_forms_due_date ON forms(due_date) WHERE due_date IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_forms_created_at ON forms(created_at);

-- 复合索引优化常见查询
CREATE INDEX IF NOT EXISTS idx_forms_case_status ON forms(case_id, status);
CREATE INDEX IF NOT EXISTS idx_forms_type_status ON forms(form_type, status);
CREATE INDEX IF NOT EXISTS idx_forms_assigned_status ON forms(assigned_to, status);
CREATE INDEX IF NOT EXISTS idx_forms_validation_priority ON forms(validation_status, priority);

-- JSONB字段优化索引（用于表格数据快速搜索）
CREATE INDEX IF NOT EXISTS idx_forms_form_data_gin ON forms USING gin(form_data);
CREATE INDEX IF NOT EXISTS idx_forms_template_config_gin ON forms USING gin(template_config);
CREATE INDEX IF NOT EXISTS idx_forms_ai_suggestions_gin ON forms USING gin(ai_suggestions);

-- =====================================
-- 触发器 - 自动化业务逻辑
-- =====================================

-- 表格更新时间触发器
CREATE TRIGGER update_forms_updated_at 
    BEFORE UPDATE ON forms
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Note: 批注相关触发器已在 document_annotations 表中实现

-- 表格完成度自动计算触发器
CREATE OR REPLACE FUNCTION update_form_completion()
RETURNS TRIGGER AS $$
BEGIN
    -- 当form_data更新时，重新计算完成度
    IF OLD.form_data IS DISTINCT FROM NEW.form_data THEN
        -- 简化的完成度计算逻辑
        -- 实际业务逻辑应该根据template_config来计算
        NEW.completion_percentage = CASE 
            WHEN jsonb_array_length(COALESCE(NEW.form_data, '{}'::jsonb)) > 0 THEN 
                LEAST(100, (jsonb_array_length(NEW.form_data) * 10))
            ELSE 0
        END;
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER form_completion_auto_update
    BEFORE UPDATE ON forms
    FOR EACH ROW
    WHEN (OLD.form_data IS DISTINCT FROM NEW.form_data)
    EXECUTE FUNCTION update_form_completion();

-- =====================================
-- 性能测试查询
-- =====================================

-- 测试查询性能（目标: <200ms）
-- 1. 按案件ID查询表格
-- EXPLAIN ANALYZE SELECT * FROM forms WHERE case_id = 'sample-uuid' AND status != 'archived';

-- 2. 按状态查询表格
-- EXPLAIN ANALYZE SELECT * FROM forms WHERE status = 'pending_validation' ORDER BY priority DESC, created_at ASC;

-- 3. 查询表格及其批注
-- EXPLAIN ANALYZE 
-- SELECT f.*, COUNT(fa.id) as annotation_count
-- FROM forms f
-- LEFT JOIN form_annotations fa ON fa.form_id = f.id AND fa.status = 'active'
-- WHERE f.case_id = 'sample-uuid'
-- GROUP BY f.id
-- ORDER BY f.created_at DESC;

-- 4. 复杂查询：按类型和状态查询
-- EXPLAIN ANALYZE
-- SELECT f.*, c.case_type, c.status as case_status
-- FROM forms f
-- JOIN cases c ON c.id = f.case_id
-- WHERE f.form_type = 'work_permit' 
-- AND f.status IN ('validated', 'finalized')
-- AND c.status = 'active'
-- ORDER BY f.due_date ASC NULLS LAST;