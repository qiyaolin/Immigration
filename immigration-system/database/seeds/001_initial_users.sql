-- 移民服务系统初始用户数据
-- 注意: 所有密码都是对应的角色名 + "123" (例如: admin123, manager123)

-- 清理现有数据 (仅开发/测试环境)
TRUNCATE TABLE customer_profiles CASCADE;
TRUNCATE TABLE users CASCADE;

-- 管理员账户 (密码: admin123, manager123)
INSERT INTO users (id, email, password_hash, role, status) VALUES
('550e8400-e29b-41d4-a716-446655440000', 'admin@immigration.com', E'$2a$10$vtrSRqIV3VmGIcezEI2TW.UN0atSGKQo4vA9sVDztlUctSWtx9zyW', 'admin', 'active'),
('550e8400-e29b-41d4-a716-446655440001', 'manager@immigration.com', E'$2a$10$7UtbUP03E/fA2dzetBadDuLRiQyyzmAnx6zaNtCZjEIswSnM5pwsO', 'manager', 'active');

-- 测试顾问账户 (密码: consultant123, processor123)
INSERT INTO users (id, email, password_hash, role, status) VALUES
('550e8400-e29b-41d4-a716-446655440002', 'consultant1@immigration.com', E'$2a$10$rPltrArGe.dMJjF32fodxOqgWyOrYC8uGZ.bfbLZEm6NoYMo.yswi', 'consultant', 'active'),
('550e8400-e29b-41d4-a716-446655440003', 'processor1@immigration.com', E'$2a$10$wUW2wi7UZcd0IjcwoytwKeDzClLKlw96JtTwqsJrhVVIJW.CKuZEy', 'document_processor', 'active');

-- 测试客户账户 (密码: customer123)
INSERT INTO users (id, email, password_hash, role, status) VALUES
('550e8400-e29b-41d4-a716-446655440004', 'customer1@test.com', E'$2a$10$fHD4jp5N2Y8Vskr3y7RxjOLOUgOv6AbiudL8hpj76asP3Ly8Pm99W', 'customer', 'active'),
('550e8400-e29b-41d4-a716-446655440005', 'customer2@test.com', E'$2a$10$fHD4jp5N2Y8Vskr3y7RxjOLOUgOv6AbiudL8hpj76asP3Ly8Pm99W', 'customer', 'pending');

-- 客户档案数据
INSERT INTO customer_profiles (id, user_id, first_name, last_name, chinese_name, phone, wechat, date_of_birth, passport_number, current_address, preferred_language, source_channel) VALUES
('650e8400-e29b-41d4-a716-446655440000', '550e8400-e29b-41d4-a716-446655440004', 'John', 'Doe', '约翰·多', '+1 (514) 123-4567', 'johndoe_ca', '1990-05-15', 'AB1234567', '123 Main St, Montreal, QC H3A 1A1', 'zh-CN', 'website'),
('650e8400-e29b-41d4-a716-446655440001', '550e8400-e29b-41d4-a716-446655440005', 'Jane', 'Smith', '简·史密斯', '+1 (514) 987-6543', 'janesmith_mtl', '1985-08-22', 'CD9876543', '456 Oak Ave, Toronto, ON M5V 2K3', 'en', 'referral');