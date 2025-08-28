-- Complete Test Database Setup Script
-- This script ensures all required tables are created for the immigration system

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Set timezone
SET timezone = 'UTC';

-- Drop existing tables in the correct order (reverse dependency order)
DROP TABLE IF EXISTS field_locks CASCADE;
DROP TABLE IF EXISTS collaboration_sessions CASCADE;
DROP TABLE IF EXISTS document_annotations CASCADE;
DROP TABLE IF EXISTS document_review_tasks CASCADE;
DROP TABLE IF EXISTS document_templates CASCADE;
DROP TABLE IF EXISTS document_access_logs CASCADE;
DROP TABLE IF EXISTS document_versions CASCADE;
DROP TABLE IF EXISTS documents CASCADE;
DROP TABLE IF EXISTS case_status_history CASCADE;
DROP TABLE IF EXISTS case_type_configs CASCADE;
DROP TABLE IF EXISTS review_task CASCADE;
DROP TABLE IF EXISTS annotation CASCADE;
DROP TABLE IF EXISTS tasks CASCADE;
DROP TABLE IF EXISTS cases CASCADE;
DROP TABLE IF EXISTS customer_profiles CASCADE;
DROP TABLE IF EXISTS users CASCADE;

-- Create updated_at trigger function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- =================== CORE TABLES ===================

-- Users table (with TypeORM naming conventions)
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255),
    role VARCHAR(50) CHECK (role IN ('customer', 'consultant', 'document_processor', 'manager', 'admin')),
    status VARCHAR(20) CHECK (status IN ('active', 'inactive', 'pending')) DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Customer profiles table
CREATE TABLE customer_profiles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    chinese_name VARCHAR(100),
    phone VARCHAR(20),
    wechat VARCHAR(100),
    date_of_birth DATE,
    passport_number VARCHAR(50),
    current_address TEXT,
    preferred_language VARCHAR(10) CHECK (preferred_language IN ('zh-CN', 'zh-TW', 'en', 'fr')) DEFAULT 'zh-CN',
    source_channel VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Cases table
CREATE TABLE cases (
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

-- Tasks table
CREATE TABLE tasks (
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

-- Documents table (matching TypeORM entity)
CREATE TABLE documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    case_id UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    uploaded_by UUID NOT NULL REFERENCES users(id) ON DELETE SET NULL,
    document_type VARCHAR(100) NOT NULL,
    document_category VARCHAR(50) NOT NULL CHECK (document_category IN (
        'identity', 'education', 'employment', 'financial', 'medical', 
        'legal', 'government_form', 'supporting', 'other'
    )),
    file_name VARCHAR(255) NOT NULL,
    original_file_name VARCHAR(255) NOT NULL,
    file_path VARCHAR(500) NOT NULL,
    file_size BIGINT NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    file_hash VARCHAR(64) NOT NULL,
    status VARCHAR(20) NOT NULL CHECK (status IN (
        'uploaded', 'virus_scanning', 'scan_failed', 'under_review', 
        'approved', 'rejected', 'needs_revision', 'archived'
    )) DEFAULT 'uploaded',
    version INTEGER NOT NULL DEFAULT 1,
    parent_document_id UUID REFERENCES documents(id) ON DELETE SET NULL,
    is_current_version BOOLEAN NOT NULL DEFAULT true,
    metadata JSONB DEFAULT '{}',
    ocr_extracted_text TEXT,
    language VARCHAR(10),
    page_count INTEGER,
    is_sensitive BOOLEAN NOT NULL DEFAULT false,
    encryption_key VARCHAR(255),
    access_level VARCHAR(20) DEFAULT 'normal' CHECK (access_level IN ('normal', 'confidential', 'restricted')),
    expiry_date DATE,
    is_required BOOLEAN NOT NULL DEFAULT false,
    priority VARCHAR(10) DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
    reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMP,
    review_notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Annotations table (matching TypeORM entity)
CREATE TABLE annotation (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    review_task_id UUID,
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE SET NULL,
    annotation_type VARCHAR(20) NOT NULL CHECK (annotation_type IN (
        'required', 'suggestion', 'question', 'resolved', 'info'
    )),
    severity VARCHAR(10) DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    page_number INTEGER,
    position_x DECIMAL(10,6),
    position_y DECIMAL(10,6),
    selection_text TEXT,
    title VARCHAR(255),
    content TEXT NOT NULL,
    suggested_text TEXT,
    status VARCHAR(15) NOT NULL CHECK (status IN (
        'active', 'resolved', 'disputed', 'cancelled'
    )) DEFAULT 'active',
    resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    resolved_at TIMESTAMP,
    resolution_comment TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Review Tasks table (matching TypeORM entity)
CREATE TABLE review_task (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    case_id UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    assigned_to UUID NOT NULL REFERENCES users(id) ON DELETE SET NULL,
    assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
    task_type VARCHAR(20) NOT NULL CHECK (task_type IN (
        'initial_review', 'quality_check', 'final_approval', 'revision_review'
    )),
    priority VARCHAR(10) DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
    status VARCHAR(15) NOT NULL CHECK (status IN (
        'pending', 'in_progress', 'completed', 'cancelled'
    )) DEFAULT 'pending',
    due_date TIMESTAMP,
    completed_at TIMESTAMP,
    review_result VARCHAR(20) CHECK (review_result IN (
        'approved', 'rejected', 'needs_revision', 'requires_clarification'
    )),
    review_comments TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =================== SUPPORT TABLES ===================

-- Case type configurations
CREATE TABLE case_type_configs (
    case_type VARCHAR(20) PRIMARY KEY,
    base_priority_weight DECIMAL(3,2) DEFAULT 1.0,
    estimated_total_hours INTEGER DEFAULT 40,
    requires_consultant BOOLEAN DEFAULT true,
    requires_processor BOOLEAN DEFAULT true,
    auto_create_tasks TEXT[],
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Case status history
CREATE TABLE case_status_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    case_id UUID REFERENCES cases(id) ON DELETE CASCADE,
    old_status VARCHAR(30),
    new_status VARCHAR(30) NOT NULL,
    changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    change_reason TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Document versions
CREATE TABLE document_versions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    version_number INTEGER NOT NULL,
    file_path VARCHAR(500) NOT NULL,
    file_size BIGINT NOT NULL,
    file_hash VARCHAR(64) NOT NULL,
    uploaded_by UUID NOT NULL REFERENCES users(id) ON DELETE SET NULL,
    change_summary TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Document access logs
CREATE TABLE document_access_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    access_type VARCHAR(20) NOT NULL CHECK (access_type IN (
        'view', 'download', 'upload', 'update', 'delete', 'share'
    )),
    ip_address INET,
    user_agent TEXT,
    success BOOLEAN NOT NULL DEFAULT true,
    error_message TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Document templates
CREATE TABLE document_templates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    description TEXT,
    case_type VARCHAR(20) REFERENCES case_type_configs(case_type),
    document_category VARCHAR(50) NOT NULL,
    is_required BOOLEAN NOT NULL DEFAULT false,
    template_fields JSONB DEFAULT '{}',
    validation_rules JSONB DEFAULT '{}',
    display_order INTEGER DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =================== COLLABORATION TABLES ===================

-- Collaboration sessions
CREATE TABLE collaboration_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    case_id UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    session_name VARCHAR(255) NOT NULL,
    primary_reviewer UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    secondary_reviewer UUID REFERENCES users(id) ON DELETE SET NULL,
    status VARCHAR(15) NOT NULL CHECK (status IN (
        'active', 'completed', 'suspended', 'cancelled'
    )) DEFAULT 'active',
    session_data JSONB DEFAULT '{}',
    started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    ended_at TIMESTAMP,
    locked_fields JSONB DEFAULT '[]',
    last_sync_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Field locks
CREATE TABLE field_locks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID NOT NULL REFERENCES collaboration_sessions(id) ON DELETE CASCADE,
    field_path VARCHAR(500) NOT NULL,
    locked_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lock_type VARCHAR(20) DEFAULT 'edit' CHECK (lock_type IN ('edit', 'review')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP NOT NULL DEFAULT (CURRENT_TIMESTAMP + INTERVAL '30 minutes')
);

-- =================== INDEXES FOR PERFORMANCE ===================

-- Basic indexes
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_role ON users(role);
CREATE INDEX idx_users_status ON users(status);
CREATE INDEX idx_customer_profiles_user_id ON customer_profiles(user_id);

-- Cases indexes
CREATE UNIQUE INDEX idx_cases_case_number ON cases(case_number);
CREATE INDEX idx_cases_customer_id ON cases(customer_id);
CREATE INDEX idx_cases_case_type ON cases(case_type);
CREATE INDEX idx_cases_status ON cases(status);
CREATE INDEX idx_cases_assigned_consultant ON cases(assigned_consultant);
CREATE INDEX idx_cases_assigned_processor ON cases(assigned_processor);
CREATE INDEX idx_cases_priority ON cases(priority);

-- Tasks indexes
CREATE INDEX idx_tasks_case_id ON tasks(case_id);
CREATE INDEX idx_tasks_assigned_to ON tasks(assigned_to);
CREATE INDEX idx_tasks_status ON tasks(status);
CREATE INDEX idx_tasks_task_type ON tasks(task_type);

-- Documents indexes
CREATE INDEX idx_documents_case_id ON documents(case_id);
CREATE INDEX idx_documents_uploaded_by ON documents(uploaded_by);
CREATE INDEX idx_documents_document_type ON documents(document_type);
CREATE INDEX idx_documents_status ON documents(status);
CREATE INDEX idx_documents_file_hash ON documents(file_hash);

-- Annotations indexes
CREATE INDEX idx_annotation_document_id ON annotation(document_id);
CREATE INDEX idx_annotation_created_by ON annotation(created_by);
CREATE INDEX idx_annotation_status ON annotation(status);

-- Review tasks indexes
CREATE INDEX idx_review_task_document_id ON review_task(document_id);
CREATE INDEX idx_review_task_case_id ON review_task(case_id);
CREATE INDEX idx_review_task_assigned_to ON review_task(assigned_to);
CREATE INDEX idx_review_task_status ON review_task(status);

-- =================== TRIGGERS ===================

-- Add update triggers for tables with updated_at
CREATE TRIGGER update_users_updated_at 
    BEFORE UPDATE ON users 
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_cases_updated_at 
    BEFORE UPDATE ON cases 
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_tasks_updated_at 
    BEFORE UPDATE ON tasks 
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_documents_updated_at 
    BEFORE UPDATE ON documents 
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_annotation_updated_at 
    BEFORE UPDATE ON annotation 
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_review_task_updated_at 
    BEFORE UPDATE ON review_task 
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- =================== CASE NUMBER GENERATION ===================

CREATE OR REPLACE FUNCTION generate_case_number(case_type_param VARCHAR)
RETURNS VARCHAR AS $$
DECLARE
    prefix VARCHAR(3);
    year VARCHAR(4);
    sequence_num INTEGER;
    case_number VARCHAR(50);
BEGIN
    year := EXTRACT(YEAR FROM CURRENT_DATE)::VARCHAR;
    
    CASE case_type_param
        WHEN 'study_permit' THEN prefix := 'SP';
        WHEN 'work_permit' THEN prefix := 'WP';
        WHEN 'pr_skilled' THEN prefix := 'PRS';
        WHEN 'pr_experience' THEN prefix := 'PRE';
        WHEN 'pr_family' THEN prefix := 'PRF';
        WHEN 'citizenship' THEN prefix := 'CIT';
        ELSE prefix := 'GEN';
    END CASE;
    
    SELECT COALESCE(MAX(
        CAST(SUBSTRING(case_number FROM LENGTH(prefix || year) + 1) AS INTEGER)
    ), 0) + 1
    INTO sequence_num
    FROM cases 
    WHERE case_number LIKE prefix || year || '%';
    
    case_number := prefix || year || LPAD(sequence_num::TEXT, 6, '0');
    
    RETURN case_number;
END;
$$ LANGUAGE plpgsql;

-- =================== INITIAL DATA ===================

-- Insert case type configurations
INSERT INTO case_type_configs (case_type, base_priority_weight, estimated_total_hours, auto_create_tasks) VALUES
('study_permit', 1.0, 30, ARRAY['consultation', 'document_collection', 'form_preparation', 'application_submission', 'follow_up']),
('work_permit', 1.2, 25, ARRAY['consultation', 'document_collection', 'form_preparation', 'application_submission']),
('pr_skilled', 2.0, 80, ARRAY['consultation', 'document_collection', 'document_review', 'form_preparation', 'form_review', 'application_submission', 'follow_up']),
('pr_experience', 1.8, 60, ARRAY['consultation', 'document_collection', 'form_preparation', 'form_review', 'application_submission', 'follow_up']),
('pr_family', 1.5, 50, ARRAY['consultation', 'document_collection', 'form_preparation', 'application_submission', 'follow_up']),
('citizenship', 1.3, 40, ARRAY['consultation', 'document_collection', 'form_preparation', 'application_submission', 'follow_up']);

-- Create system admin user for templates
INSERT INTO users (email, role, status) VALUES ('system@immigration.local', 'admin', 'active')
ON CONFLICT (email) DO NOTHING;

-- Basic document templates
INSERT INTO document_templates (name, description, case_type, document_category, is_required, display_order, created_by) 
SELECT 
    'Passport Copy', 
    'Valid passport biographical pages', 
    'study_permit', 
    'identity', 
    true, 
    1, 
    u.id
FROM users u WHERE u.email = 'system@immigration.local'
ON CONFLICT DO NOTHING;

COMMIT;

-- Summary
SELECT 'Database setup completed successfully' AS status;