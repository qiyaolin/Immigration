-- 移民服务系统数据库完整性验证
-- 任务4完成验证脚本

\echo '=== 移民服务系统数据库验证报告 ==='

-- 1. 表结构验证
\echo '1. 检查表是否存在'
SELECT 
    schemaname,
    tablename,
    tableowner
FROM pg_tables 
WHERE schemaname = 'public' 
ORDER BY tablename;

-- 2. 用户数据统计
\echo '2. 用户角色分布'
SELECT 
    role,
    status,
    COUNT(*) as user_count
FROM users 
GROUP BY role, status 
ORDER BY role, status;

-- 3. 客户档案统计
\echo '3. 客户档案语言分布'
SELECT 
    preferred_language,
    COUNT(*) as profile_count
FROM customer_profiles 
GROUP BY preferred_language 
ORDER BY preferred_language;

-- 4. 外键关系验证
\echo '4. 用户-档案关联验证'
SELECT 
    u.role,
    u.email,
    CASE 
        WHEN cp.id IS NOT NULL THEN '有档案'
        ELSE '无档案'
    END as profile_status
FROM users u 
LEFT JOIN customer_profiles cp ON u.id = cp.user_id 
ORDER BY u.role, u.email;

-- 5. 索引验证
\echo '5. 索引状态检查'
SELECT 
    tablename,
    indexname,
    indexdef
FROM pg_indexes 
WHERE schemaname = 'public' 
ORDER BY tablename, indexname;

-- 6. 约束验证
\echo '6. 约束检查'
SELECT 
    table_name,
    constraint_name,
    constraint_type
FROM information_schema.table_constraints 
WHERE table_schema = 'public' 
ORDER BY table_name, constraint_type;

-- 7. 数据完整性检查
\echo '7. 数据完整性检查'
-- 检查孤立的客户档案
SELECT 
    CASE 
        WHEN COUNT(*) = 0 THEN '✅ 无孤立客户档案'
        ELSE '❌ 发现 ' || COUNT(*) || ' 个孤立客户档案'
    END as orphaned_profiles_check
FROM customer_profiles cp
LEFT JOIN users u ON cp.user_id = u.id
WHERE u.id IS NULL;

-- 检查重复邮箱
SELECT 
    CASE 
        WHEN COUNT(*) = 0 THEN '✅ 无重复邮箱'
        ELSE '❌ 发现重复邮箱'
    END as duplicate_emails_check
FROM (
    SELECT email, COUNT(*) as count
    FROM users 
    GROUP BY email 
    HAVING COUNT(*) > 1
) duplicates;

-- 8. 验证结果汇总
\echo '8. 验证结果汇总'
SELECT 
    '用户总数' as metric,
    COUNT(*)::text as value
FROM users
UNION ALL
SELECT 
    '客户档案总数' as metric,
    COUNT(*)::text as value
FROM customer_profiles
UNION ALL
SELECT 
    '管理员数量' as metric,
    COUNT(*)::text as value
FROM users 
WHERE role = 'admin'
UNION ALL
SELECT 
    '活跃用户数' as metric,
    COUNT(*)::text as value
FROM users 
WHERE status = 'active';

\echo '=== 验证完成 ==='