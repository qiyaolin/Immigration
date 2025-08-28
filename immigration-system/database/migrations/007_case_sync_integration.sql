-- Migration 007: Case Management System Integration
-- Description: Add tables and indexes for case-table association, status synchronization, and progress tracking

-- 1. 案件状态历史表 (Case Status History)
CREATE TABLE IF NOT EXISTS case_status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    old_status VARCHAR(50) NOT NULL,
    new_status VARCHAR(50) NOT NULL,
    changed_by UUID NOT NULL REFERENCES users(id) ON DELETE SET NULL,
    change_reason TEXT,
    sync_data JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. 案件同步设置表 (Case Synchronization Settings)
CREATE TABLE IF NOT EXISTS case_sync_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID NOT NULL UNIQUE REFERENCES cases(id) ON DELETE CASCADE,
    auto_sync_enabled BOOLEAN DEFAULT true,
    sync_interval_minutes INTEGER DEFAULT 5,
    last_sync_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    sync_rules JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. 任务关联表 (Task Associations) - 简化版，不依赖forms表
CREATE TABLE IF NOT EXISTS task_associations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    association_type VARCHAR(50) DEFAULT 'standard',
    dependency_rules JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    
    UNIQUE(case_id, task_id)
);

-- 4. 案件进度快照表 (Case Progress Snapshots)
CREATE TABLE IF NOT EXISTS case_progress_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    snapshot_date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    overall_progress INTEGER DEFAULT 0 CHECK (overall_progress >= 0 AND overall_progress <= 100),
    tasks_progress JSONB DEFAULT '{}',
    forms_progress JSONB DEFAULT '{}',
    documents_progress JSONB DEFAULT '{}',
    status_at_snapshot VARCHAR(50) NOT NULL,
    milestone_achieved VARCHAR(100),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL
);

-- 5. 创建索引以优化查询性能

-- 案件状态历史索引
CREATE INDEX IF NOT EXISTS idx_case_status_history_case_id ON case_status_history(case_id);
CREATE INDEX IF NOT EXISTS idx_case_status_history_created_at ON case_status_history(created_at);
CREATE INDEX IF NOT EXISTS idx_case_status_history_new_status ON case_status_history(new_status);

-- 案件同步设置索引
CREATE INDEX IF NOT EXISTS idx_case_sync_settings_case_id ON case_sync_settings(case_id);
CREATE INDEX IF NOT EXISTS idx_case_sync_settings_auto_sync ON case_sync_settings(auto_sync_enabled);
CREATE INDEX IF NOT EXISTS idx_case_sync_settings_last_sync ON case_sync_settings(last_sync_at);

-- 任务关联索引
CREATE INDEX IF NOT EXISTS idx_task_assoc_case_id ON task_associations(case_id);
CREATE INDEX IF NOT EXISTS idx_task_assoc_task_id ON task_associations(task_id);

-- 案件进度快照索引
CREATE INDEX IF NOT EXISTS idx_case_progress_snapshots_case_id ON case_progress_snapshots(case_id);
CREATE INDEX IF NOT EXISTS idx_case_progress_snapshots_date ON case_progress_snapshots(snapshot_date);
CREATE INDEX IF NOT EXISTS idx_case_progress_snapshots_status ON case_progress_snapshots(status_at_snapshot);

-- 6. 添加触发器以自动更新同步设置的 updated_at 字段
CREATE OR REPLACE FUNCTION update_case_sync_settings_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_case_sync_settings_updated_at
    BEFORE UPDATE ON case_sync_settings
    FOR EACH ROW
    EXECUTE FUNCTION update_case_sync_settings_timestamp();

-- 7. 为现有案件创建默认同步设置
INSERT INTO case_sync_settings (case_id, auto_sync_enabled, sync_interval_minutes, last_sync_at)
SELECT 
    id as case_id,
    true as auto_sync_enabled,
    5 as sync_interval_minutes,
    NOW() as last_sync_at
FROM cases
WHERE id NOT IN (SELECT case_id FROM case_sync_settings);

-- 8. 添加数据约束和验证
ALTER TABLE case_status_history 
    ADD CONSTRAINT chk_status_history_valid_status 
    CHECK (
        old_status IN ('consultation', 'document_preparation', 'submitted', 'processing', 'approved', 'rejected', 'closed') AND
        new_status IN ('consultation', 'document_preparation', 'submitted', 'processing', 'approved', 'rejected', 'closed')
    );

ALTER TABLE case_sync_settings 
    ADD CONSTRAINT chk_sync_settings_interval 
    CHECK (sync_interval_minutes > 0 AND sync_interval_minutes <= 60);

ALTER TABLE case_progress_snapshots
    ADD CONSTRAINT chk_progress_valid_status
    CHECK (status_at_snapshot IN ('consultation', 'document_preparation', 'submitted', 'processing', 'approved', 'rejected', 'closed'));

-- 9. 添加注释说明
COMMENT ON TABLE case_status_history IS '案件状态变更历史记录表';
COMMENT ON TABLE case_sync_settings IS '案件自动状态同步设置表';
COMMENT ON TABLE task_associations IS '任务关联关系表';
COMMENT ON TABLE case_progress_snapshots IS '案件进度快照表，用于进度跟踪和分析';

COMMENT ON COLUMN case_status_history.sync_data IS '同步时的进度数据快照';
COMMENT ON COLUMN case_sync_settings.sync_rules IS '自定义同步规则配置';
COMMENT ON COLUMN task_associations.dependency_rules IS '任务依赖规则配置';
COMMENT ON COLUMN case_progress_snapshots.milestone_achieved IS '达成的里程碑标识';