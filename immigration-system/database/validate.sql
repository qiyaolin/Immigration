-- 数据库脚本验证测试
-- 此脚本用于验证数据库架构和种子数据的一致性

-- 验证步骤 1: 检查表结构
\echo '=== 验证表结构 ==='

-- 验证用户表结构
SELECT 
    column_name, 
    data_type, 
    is_nullable, 
    column_default
FROM information_schema.columns 
WHERE table_name = 'users' 
ORDER BY ordinal_position;

-- 验证客户档案表结构
SELECT 
    column_name, 
    data_type, 
    is_nullable, 
    column_default
FROM information_schema.columns 
WHERE table_name = 'customer_profiles' 
ORDER BY ordinal_position;

-- 验证步骤 2: 检查约束
\echo '=== 验证约束 ==='

-- 检查用户表约束
SELECT 
    constraint_name, 
    constraint_type 
FROM information_schema.table_constraints 
WHERE table_name = 'users';

-- 检查客户档案表约束
SELECT 
    constraint_name, 
    constraint_type 
FROM information_schema.table_constraints 
WHERE table_name = 'customer_profiles';

-- 验证步骤 3: 检查索引
\echo '=== 验证索引 ==='

SELECT 
    indexname, 
    indexdef 
FROM pg_indexes 
WHERE tablename IN ('users', 'customer_profiles');

-- 验证步骤 4: 检查种子数据
\echo '=== 验证种子数据 ==='

-- 检查用户数量和角色分布
SELECT 
    role, 
    status, 
    COUNT(*) as count 
FROM users 
GROUP BY role, status 
ORDER BY role;

-- 检查客户档案关联
SELECT 
    u.role,
    u.email,
    cp.first_name,
    cp.last_name,
    cp.preferred_language
FROM users u
LEFT JOIN customer_profiles cp ON u.id = cp.user_id
WHERE u.role = 'customer';

-- 验证步骤 5: 检查数据完整性
\echo '=== 验证数据完整性 ==='

-- 检查外键关系
SELECT 
    COUNT(*) as orphaned_profiles
FROM customer_profiles cp
LEFT JOIN users u ON cp.user_id = u.id
WHERE u.id IS NULL;

-- 检查邮箱唯一性
SELECT 
    email, 
    COUNT(*) as count
FROM users 
GROUP BY email 
HAVING COUNT(*) > 1;

\echo '=== 验证完成 ==='