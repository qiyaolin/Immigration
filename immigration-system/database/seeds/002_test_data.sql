-- 移民服务系统测试数据
-- 用于开发和测试环境的额外测试数据

-- 额外的顾问账户
INSERT INTO users (id, email, password_hash, role, status) VALUES
('550e8400-e29b-41d4-a716-446655440010', 'consultant2@immigration.com', '$2a$10$UODLWCZldhnGDZhpB8jZDeVHLwg3pbQMS.GlyTX4QaP4.CP4dUl1y', 'consultant', 'active'),
('550e8400-e29b-41d4-a716-446655440011', 'consultant3@immigration.com', '$2a$10$UODLWCZldhnGDZhpB8jZDeVHLwg3pbQMS.GlyTX4QaP4.CP4dUl1y', 'consultant', 'inactive');

-- 额外的文档处理员账户
INSERT INTO users (id, email, password_hash, role, status) VALUES
('550e8400-e29b-41d4-a716-446655440012', 'processor2@immigration.com', '$2a$10$kATKxOopLAqCycx8jjECweccQxRxdasr.Qvoj8KsX8rejAT0nq8cO', 'document_processor', 'active');

-- 更多测试客户
INSERT INTO users (id, email, password_hash, role, status) VALUES
('550e8400-e29b-41d4-a716-446655440020', 'customer3@test.com', '$2a$10$.EIvbNjVHVbtPvGeJd5ooOxCupIuavw1ie78qBO6Okrg2km4k5/7u', 'customer', 'active'),
('550e8400-e29b-41d4-a716-446655440021', 'customer4@test.com', '$2a$10$.EIvbNjVHVbtPvGeJd5ooOxCupIuavw1ie78qBO6Okrg2km4k5/7u', 'customer', 'pending'),
('550e8400-e29b-41d4-a716-446655440022', 'customer5@test.com', '$2a$10$.EIvbNjVHVbtPvGeJd5ooOxCupIuavw1ie78qBO6Okrg2km4k5/7u', 'customer', 'inactive');

-- 对应的客户档案
INSERT INTO customer_profiles (id, user_id, first_name, last_name, chinese_name, phone, wechat, date_of_birth, passport_number, current_address, preferred_language, source_channel) VALUES
('650e8400-e29b-41d4-a716-446655440010', '550e8400-e29b-41d4-a716-446655440020', 'Alice', 'Wang', '王爱丽丝', '+1 (514) 555-0101', 'alicewang_qc', '1992-12-03', 'EF1111111', '789 Elm St, Quebec, QC G1R 5B3', 'zh-CN', 'wechat'),
('650e8400-e29b-41d4-a716-446655440011', '550e8400-e29b-41d4-a716-446655440021', 'Bob', 'Chen', '陈博', '+1 (416) 555-0202', 'bobchen_to', '1988-03-17', 'GH2222222', '321 Pine St, Vancouver, BC V6B 1A1', 'zh-TW', 'exhibition'),
('650e8400-e29b-41d4-a716-446655440012', '550e8400-e29b-41d4-a716-446655440022', 'Marie', 'Dubois', '玛丽·杜波依', '+1 (514) 555-0303', 'marie_dubois', '1995-07-28', 'IJ3333333', '654 Maple Ave, Ottawa, ON K1A 0A1', 'fr', 'referral');