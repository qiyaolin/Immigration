-- 添加案件和任务管理功能的数据库架构
-- 第二阶段开发：案件管理系统

-- 案件表
CREATE TABLE IF NOT EXISTS cases (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    case_number VARCHAR(50) UNIQUE NOT NULL,
    customer_id UUID REFERENCES users(id) ON DELETE CASCADE,
    case_type VARCHAR(20) CHECK (case_type IN ('study_permit', 'work_permit', 'pr_skilled', 'pr_experience', 'pr_family', 'citizenship')) NOT NULL,
    status VARCHAR(30) CHECK (status IN ('consultation', 'document_preparation', 'submitted', 'processing', 'approved', 'rejected', 'closed')) DEFAULT 'consultation',
    assigned_consultant UUID REFERENCES users(id) ON DELETE SET NULL,
    assigned_processor UUID REFERENCES users(id) ON DELETE SET NULL,
    reviewer_processor UUID REFERENCES users(id) ON DELETE SET NULL,
    priority VARCHAR(10) CHECK (priority IN ('low', 'normal', 'high', 'urgent')) DEFAULT 'normal',
    deadline DATE,
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 任务表
CREATE TABLE IF NOT EXISTS tasks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    case_id UUID REFERENCES cases(id) ON DELETE CASCADE,
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
    task_type VARCHAR(30) CHECK (task_type IN (
        'consultation', 
        'document_collection', 
        'document_review', 
        'form_preparation', 
        'form_review', 
        'application_submission', 
        'follow_up', 
        'client_communication', 
        'quality_check', 
        'final_review'
    )) NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    status VARCHAR(15) CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled')) DEFAULT 'pending',
    priority VARCHAR(10) CHECK (priority IN ('low', 'normal', 'high', 'urgent')) DEFAULT 'normal',
    due_date TIMESTAMP,
    completed_at TIMESTAMP,
    completion_notes TEXT,
    estimated_hours INTEGER,
    actual_hours INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 创建索引优化查询性能
-- 案件表索引
CREATE UNIQUE INDEX idx_cases_case_number ON cases(case_number);
CREATE INDEX idx_cases_customer_id ON cases(customer_id);
CREATE INDEX idx_cases_case_type ON cases(case_type);
CREATE INDEX idx_cases_status ON cases(status);
CREATE INDEX idx_cases_assigned_consultant ON cases(assigned_consultant);
CREATE INDEX idx_cases_assigned_processor ON cases(assigned_processor);
CREATE INDEX idx_cases_priority ON cases(priority);
CREATE INDEX idx_cases_created_at ON cases(created_at);
CREATE INDEX idx_cases_deadline ON cases(deadline);

-- 任务表索引
CREATE INDEX idx_tasks_case_id ON tasks(case_id);
CREATE INDEX idx_tasks_assigned_to ON tasks(assigned_to);
CREATE INDEX idx_tasks_assigned_by ON tasks(assigned_by);
CREATE INDEX idx_tasks_task_type ON tasks(task_type);
CREATE INDEX idx_tasks_status ON tasks(status);
CREATE INDEX idx_tasks_priority ON tasks(priority);
CREATE INDEX idx_tasks_due_date ON tasks(due_date);
CREATE INDEX idx_tasks_created_at ON tasks(created_at);

-- 复合索引 (多字段查询优化)
CREATE INDEX idx_cases_status_priority ON cases(status, priority);
CREATE INDEX idx_cases_customer_consultant ON cases(customer_id, assigned_consultant);
CREATE INDEX idx_tasks_assignee_status ON tasks(assigned_to, status);
CREATE INDEX idx_tasks_case_status ON tasks(case_id, status);

-- 为cases表添加更新时间触发器
CREATE TRIGGER update_cases_updated_at BEFORE UPDATE ON cases
FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

-- 为tasks表添加更新时间触发器  
CREATE TRIGGER update_tasks_updated_at BEFORE UPDATE ON tasks
FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

-- 创建案件编号生成函数
CREATE OR REPLACE FUNCTION generate_case_number(case_type_param VARCHAR)
RETURNS VARCHAR AS $$
DECLARE
    prefix VARCHAR(3);
    year VARCHAR(4);
    sequence_num INTEGER;
    case_number VARCHAR(50);
BEGIN
    -- 获取年份
    year := EXTRACT(YEAR FROM CURRENT_DATE)::VARCHAR;
    
    -- 根据案件类型设置前缀
    CASE case_type_param
        WHEN 'study_permit' THEN prefix := 'SP';
        WHEN 'work_permit' THEN prefix := 'WP';
        WHEN 'pr_skilled' THEN prefix := 'PRS';
        WHEN 'pr_experience' THEN prefix := 'PRE';
        WHEN 'pr_family' THEN prefix := 'PRF';
        WHEN 'citizenship' THEN prefix := 'CIT';
        ELSE prefix := 'GEN';
    END CASE;
    
    -- 获取该类型当年的下一个序列号
    SELECT COALESCE(MAX(
        CAST(SUBSTRING(case_number FROM LENGTH(prefix || year) + 1) AS INTEGER)
    ), 0) + 1
    INTO sequence_num
    FROM cases 
    WHERE case_number LIKE prefix || year || '%';
    
    -- 生成最终的案件编号 (6位序列号，不足补0)
    case_number := prefix || year || LPAD(sequence_num::TEXT, 6, '0');
    
    RETURN case_number;
END;
$$ LANGUAGE plpgsql;

-- 创建案件状态变更日志表
CREATE TABLE case_status_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    case_id UUID REFERENCES cases(id) ON DELETE CASCADE,
    old_status VARCHAR(30),
    new_status VARCHAR(30) NOT NULL,
    changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    change_reason TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 案件状态历史索引
CREATE INDEX idx_case_status_history_case_id ON case_status_history(case_id);
CREATE INDEX idx_case_status_history_created_at ON case_status_history(created_at);

-- 创建任务状态变更触发器（记录重要状态变更）
CREATE OR REPLACE FUNCTION log_case_status_change()
RETURNS TRIGGER AS $$
BEGIN
    -- 只有当状态实际改变时才记录
    IF OLD.status IS DISTINCT FROM NEW.status THEN
        INSERT INTO case_status_history (case_id, old_status, new_status, change_reason)
        VALUES (NEW.id, OLD.status, NEW.status, 'System status update');
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 为案件表创建状态变更触发器
CREATE TRIGGER track_case_status_changes
    AFTER UPDATE ON cases
    FOR EACH ROW
    EXECUTE FUNCTION log_case_status_change();

-- 创建工作负载统计视图
CREATE VIEW employee_workload AS
SELECT 
    u.id as employee_id,
    u.email,
    u.role,
    COUNT(CASE WHEN c.assigned_consultant = u.id THEN 1 END) as consultant_cases,
    COUNT(CASE WHEN c.assigned_processor = u.id THEN 1 END) as processor_cases,
    COUNT(CASE WHEN t.assigned_to = u.id AND t.status IN ('pending', 'in_progress') THEN 1 END) as active_tasks,
    COALESCE(AVG(CASE WHEN t.assigned_to = u.id AND t.status = 'completed' AND t.actual_hours IS NOT NULL THEN t.actual_hours END), 0) as avg_task_hours
FROM users u
LEFT JOIN cases c ON (c.assigned_consultant = u.id OR c.assigned_processor = u.id)
LEFT JOIN tasks t ON t.assigned_to = u.id
WHERE u.role IN ('consultant', 'document_processor')
GROUP BY u.id, u.email, u.role;

-- 创建案件统计视图
CREATE VIEW case_statistics AS
SELECT
    case_type,
    status,
    priority,
    COUNT(*) as case_count,
    AVG(EXTRACT(EPOCH FROM (COALESCE(updated_at, created_at) - created_at)) / 86400) as avg_processing_days,
    COUNT(CASE WHEN deadline IS NOT NULL AND deadline < CURRENT_DATE AND status NOT IN ('approved', 'rejected', 'closed') THEN 1 END) as overdue_count
FROM cases
GROUP BY case_type, status, priority
ORDER BY case_type, status, priority;

-- 创建任务统计视图
CREATE VIEW task_statistics AS
SELECT
    task_type,
    status,
    priority,
    COUNT(*) as task_count,
    AVG(CASE WHEN actual_hours IS NOT NULL THEN actual_hours ELSE estimated_hours END) as avg_hours,
    COUNT(CASE WHEN due_date IS NOT NULL AND due_date < CURRENT_TIMESTAMP AND status NOT IN ('completed', 'cancelled') THEN 1 END) as overdue_count
FROM tasks
GROUP BY task_type, status, priority
ORDER BY task_type, status, priority;

-- 插入一些初始数据用于测试（可选）
-- 注意：这些数据仅用于开发测试，生产环境应删除

-- 案件类型权重配置表（用于任务自动分配算法）
CREATE TABLE case_type_configs (
    case_type VARCHAR(20) PRIMARY KEY,
    base_priority_weight DECIMAL(3,2) DEFAULT 1.0,
    estimated_total_hours INTEGER DEFAULT 40,
    requires_consultant BOOLEAN DEFAULT true,
    requires_processor BOOLEAN DEFAULT true,
    auto_create_tasks TEXT[], -- JSON数组，存储需要自动创建的任务类型
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 插入案件类型配置
INSERT INTO case_type_configs (case_type, base_priority_weight, estimated_total_hours, auto_create_tasks) VALUES
('study_permit', 1.0, 30, ARRAY['consultation', 'document_collection', 'form_preparation', 'application_submission', 'follow_up']),
('work_permit', 1.2, 25, ARRAY['consultation', 'document_collection', 'form_preparation', 'application_submission']),
('pr_skilled', 2.0, 80, ARRAY['consultation', 'document_collection', 'document_review', 'form_preparation', 'form_review', 'application_submission', 'follow_up']),
('pr_experience', 1.8, 60, ARRAY['consultation', 'document_collection', 'form_preparation', 'form_review', 'application_submission', 'follow_up']),
('pr_family', 1.5, 50, ARRAY['consultation', 'document_collection', 'form_preparation', 'application_submission', 'follow_up']),
('citizenship', 1.3, 40, ARRAY['consultation', 'document_collection', 'form_preparation', 'application_submission', 'follow_up']);

-- 为配置表创建索引
CREATE INDEX idx_case_type_configs_case_type ON case_type_configs(case_type);