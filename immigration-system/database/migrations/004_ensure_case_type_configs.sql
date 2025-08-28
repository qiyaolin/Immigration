-- 数据库完整初始化脚本
-- 确保case_type_configs表存在并包含所有必要的配置数据

-- 检查并创建case_type_configs表（如果不存在）
CREATE TABLE IF NOT EXISTS case_type_configs (
    case_type VARCHAR(20) PRIMARY KEY,
    base_priority_weight DECIMAL(3,2) DEFAULT 1.0,
    estimated_total_hours INTEGER DEFAULT 40,
    requires_consultant BOOLEAN DEFAULT true,
    requires_processor BOOLEAN DEFAULT true,
    auto_create_tasks TEXT[], -- JSON数组，存储需要自动创建的任务类型
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 确保必要的索引存在
CREATE INDEX IF NOT EXISTS idx_case_type_configs_case_type ON case_type_configs(case_type);

-- 插入或更新案件类型配置数据
-- 使用ON CONFLICT DO UPDATE确保数据的完整性
INSERT INTO case_type_configs (case_type, base_priority_weight, estimated_total_hours, auto_create_tasks) VALUES
('study_permit', 1.0, 30, ARRAY['consultation', 'document_collection', 'form_preparation', 'application_submission', 'follow_up']),
('work_permit', 1.2, 25, ARRAY['consultation', 'document_collection', 'form_preparation', 'application_submission']),
('pr_skilled', 2.0, 80, ARRAY['consultation', 'document_collection', 'document_review', 'form_preparation', 'form_review', 'application_submission', 'follow_up']),
('pr_experience', 1.8, 60, ARRAY['consultation', 'document_collection', 'form_preparation', 'form_review', 'application_submission', 'follow_up']),
('pr_family', 1.5, 50, ARRAY['consultation', 'document_collection', 'form_preparation', 'application_submission', 'follow_up']),
('citizenship', 1.3, 40, ARRAY['consultation', 'document_collection', 'form_preparation', 'application_submission', 'follow_up'])
ON CONFLICT (case_type) DO UPDATE SET
    base_priority_weight = EXCLUDED.base_priority_weight,
    estimated_total_hours = EXCLUDED.estimated_total_hours,
    auto_create_tasks = EXCLUDED.auto_create_tasks;

-- 验证数据插入是否成功
SELECT 
    case_type,
    base_priority_weight,
    estimated_total_hours,
    array_length(auto_create_tasks, 1) as task_count,
    created_at
FROM case_type_configs
ORDER BY case_type;