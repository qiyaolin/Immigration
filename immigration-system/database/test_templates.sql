-- 插入文档模板测试数据
INSERT INTO document_templates (name, description, case_type, document_category, is_required, display_order, created_by) VALUES
-- 学习许可文档模板
('Passport Copy', 'Valid passport biographical pages', 'study_permit', 'identity', true, 1, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Letter of Acceptance', 'Official acceptance letter from designated learning institution', 'study_permit', 'education', true, 2, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Proof of Financial Support', 'Bank statements or financial guarantee', 'study_permit', 'financial', true, 3, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Academic Transcripts', 'Official academic records', 'study_permit', 'education', true, 4, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Language Test Results', 'IELTS/TOEFL test results', 'study_permit', 'education', false, 5, (SELECT id FROM users WHERE email = 'system@immigration.local')),

-- 工作许可文档模板
('Job Offer Letter', 'Valid job offer from Canadian employer', 'work_permit', 'employment', true, 1, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('LMIA Document', 'Labour Market Impact Assessment', 'work_permit', 'employment', true, 2, (SELECT id FROM users WHERE email = 'system@immigration.local')),
('Employment Contract', 'Signed employment agreement', 'work_permit', 'employment', true, 3, (SELECT id FROM users WHERE email = 'system@immigration.local'));