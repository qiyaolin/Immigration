-- 数据库完整性验证脚本
-- 验证所有表和数据是否正确创建

-- 1. 验证PostgreSQL扩展
SELECT 
    'Extensions check:' as category,
    extname as name,
    'installed' as status
FROM pg_extension 
WHERE extname = 'uuid-ossp';

-- 2. 验证所有必要的表是否存在
WITH required_tables AS (
    VALUES 
        ('users'), ('customer_profiles'), ('cases'), ('tasks'), 
        ('case_type_configs'), ('documents'), ('document_annotations'),
        ('document_review_tasks'), ('collaboration_sessions'), ('field_locks')
)
SELECT 
    'Table existence check:' as category,
    rt.column1 as required_table,
    CASE 
        WHEN t.tablename IS NOT NULL THEN 'EXISTS'
        ELSE 'MISSING'
    END as status
FROM required_tables rt
LEFT JOIN pg_tables t ON t.tablename = rt.column1 AND t.schemaname = 'public'
ORDER BY rt.column1;

-- 3. 验证case_type_configs表结构和数据
SELECT 
    'case_type_configs structure check:' as category,
    column_name,
    data_type,
    is_nullable,
    column_default
FROM information_schema.columns
WHERE table_name = 'case_type_configs' AND table_schema = 'public'
ORDER BY ordinal_position;

-- 4. 验证case_type_configs数据完整性
SELECT 
    'case_type_configs data verification:' as category,
    case_type,
    base_priority_weight,
    estimated_total_hours,
    array_length(auto_create_tasks, 1) as task_count,
    CASE 
        WHEN auto_create_tasks IS NULL OR array_length(auto_create_tasks, 1) = 0 
        THEN 'ERROR: No tasks configured'
        ELSE 'OK'
    END as data_status
FROM case_type_configs
ORDER BY case_type;

-- 5. 验证关键索引是否存在
SELECT 
    'Index verification:' as category,
    schemaname,
    tablename,
    indexname,
    indexdef
FROM pg_indexes
WHERE tablename IN ('case_type_configs', 'cases', 'tasks', 'documents')
AND schemaname = 'public'
ORDER BY tablename, indexname;

-- 6. 验证触发器和函数
SELECT 
    'Functions and triggers check:' as category,
    proname as function_name,
    'function' as object_type
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
AND proname IN ('update_updated_at_column', 'generate_case_number', 'log_case_status_change')
UNION ALL
SELECT 
    'Functions and triggers check:' as category,
    tgname as trigger_name,
    'trigger' as object_type
FROM pg_trigger
WHERE tgname LIKE '%case%' OR tgname LIKE '%update%'
ORDER BY object_type, function_name;

-- 7. 最终状态汇总
SELECT 
    'Database initialization summary:' as summary,
    (SELECT COUNT(*) FROM pg_tables WHERE schemaname = 'public') as total_tables,
    (SELECT COUNT(*) FROM case_type_configs) as case_type_configs_count,
    (SELECT COUNT(*) FROM users WHERE email = 'system@immigration.local') as system_user_exists,
    CURRENT_TIMESTAMP as verification_time;