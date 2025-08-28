-- 完整数据库初始化脚本
-- 按正确顺序执行所有迁移，确保case_type_configs表完整创建

-- 1. 基础架构（UUID扩展和基础表）
\i migrations/001_initial_schema.sql

-- 2. 案件和任务管理（包含case_type_configs表）
\i migrations/002_cases_and_tasks_schema.sql

-- 3. 文档管理系统
\i migrations/003_document_management_schema.sql

-- 4. 确保case_type_configs表数据完整性
\i migrations/004_ensure_case_type_configs.sql

-- 验证初始化结果
SELECT 'Database initialization verification:' as message;

-- 验证所有关键表是否存在
SELECT 
    schemaname, 
    tablename, 
    tableowner 
FROM pg_tables 
WHERE schemaname = 'public' 
AND tablename IN ('users', 'cases', 'tasks', 'case_type_configs', 'documents')
ORDER BY tablename;

-- 验证case_type_configs表数据
SELECT 
    'case_type_configs verification:' as message,
    COUNT(*) as total_configurations,
    array_agg(case_type ORDER BY case_type) as configured_types
FROM case_type_configs;

-- 显示详细配置信息
SELECT 
    case_type,
    base_priority_weight,
    estimated_total_hours,
    array_length(auto_create_tasks, 1) as task_count,
    auto_create_tasks
FROM case_type_configs
ORDER BY case_type;