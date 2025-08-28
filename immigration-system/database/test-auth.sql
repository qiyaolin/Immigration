-- Test environment authentication setup
-- This script ensures the test database has proper authentication configured

-- Grant all privileges to test_user on the test database
GRANT ALL PRIVILEGES ON DATABASE immigration_test TO test_user;

-- Grant permissions on the public schema
GRANT ALL ON SCHEMA public TO test_user;

-- Grant permissions on all existing tables in public schema
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO test_user;

-- Grant permissions on all existing sequences in public schema
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO test_user;

-- Grant permissions on all future tables/sequences created in public schema
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL PRIVILEGES ON TABLES TO test_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL PRIVILEGES ON SEQUENCES TO test_user;

-- Ensure test_user can create databases (needed for some tests)
ALTER USER test_user CREATEDB;

-- Display confirmation
SELECT 'Test authentication setup completed successfully' as status;