#!/bin/bash

# =============================================================================
# Development Environment Setup Script
# Description: Automated setup for local development environment
# Usage: ./setup-dev.sh
# =============================================================================

set -e

# Color codes
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Print functions
print_header() {
    echo -e "\n${BLUE}===================================================${NC}"
    echo -e "${BLUE}$1${NC}"
    echo -e "${BLUE}===================================================${NC}\n"
}

print_success() {
    echo -e "${GREEN}[✓]${NC} $1"
}

print_error() {
    echo -e "${RED}[✗]${NC} $1"
    exit 1
}

print_warning() {
    echo -e "${YELLOW}[!]${NC} $1"
}

print_info() {
    echo -e "${BLUE}[i]${NC} $1"
}

# Check prerequisites
check_prerequisites() {
    print_header "Checking Prerequisites"
    
    # Check Node.js
    if command -v node &> /dev/null; then
        NODE_VERSION=$(node -v)
        print_success "Node.js installed: $NODE_VERSION"
        
        # Check Node version
        REQUIRED_NODE="18"
        CURRENT_NODE=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
        if [ "$CURRENT_NODE" -lt "$REQUIRED_NODE" ]; then
            print_warning "Node.js version $REQUIRED_NODE or higher is recommended"
        fi
    else
        print_error "Node.js is not installed. Please install Node.js 18 or higher"
    fi
    
    # Check npm
    if command -v npm &> /dev/null; then
        NPM_VERSION=$(npm -v)
        print_success "npm installed: $NPM_VERSION"
    else
        print_error "npm is not installed"
    fi
    
    # Check Docker
    if command -v docker &> /dev/null; then
        DOCKER_VERSION=$(docker --version)
        print_success "Docker installed: $DOCKER_VERSION"
        
        # Check if Docker is running
        if docker info &> /dev/null; then
            print_success "Docker daemon is running"
        else
            print_error "Docker daemon is not running. Please start Docker"
        fi
    else
        print_error "Docker is not installed. Please install Docker"
    fi
    
    # Check Docker Compose
    if command -v docker-compose &> /dev/null; then
        COMPOSE_VERSION=$(docker-compose --version)
        print_success "Docker Compose installed: $COMPOSE_VERSION"
    elif docker compose version &> /dev/null; then
        COMPOSE_VERSION=$(docker compose version)
        print_success "Docker Compose (plugin) installed: $COMPOSE_VERSION"
    else
        print_error "Docker Compose is not installed"
    fi
    
    # Check Git
    if command -v git &> /dev/null; then
        GIT_VERSION=$(git --version)
        print_success "Git installed: $GIT_VERSION"
    else
        print_error "Git is not installed"
    fi
}

# Create project structure
create_project_structure() {
    print_header "Creating Project Structure"
    
    # Create main directories
    directories=(
        "backend/src/config"
        "backend/src/controllers"
        "backend/src/middlewares"
        "backend/src/models"
        "backend/src/routes"
        "backend/src/services"
        "backend/src/utils"
        "backend/tests"
        "frontend/src/components"
        "frontend/src/pages"
        "frontend/src/services"
        "frontend/src/hooks"
        "frontend/src/utils"
        "frontend/src/store"
        "frontend/src/types"
        "frontend/public"
        "database/migrations"
        "database/seeds"
        "deployment/docker"
        "deployment/gcp"
        "deployment/nginx"
        "scripts"
        "docs"
    )
    
    for dir in "${directories[@]}"; do
        if [ ! -d "$dir" ]; then
            mkdir -p "$dir"
            print_success "Created directory: $dir"
        else
            print_info "Directory already exists: $dir"
        fi
    done
}

# Setup backend
setup_backend() {
    print_header "Setting Up Backend"
    
    cd backend
    
    # Check if package.json exists
    if [ ! -f "package.json" ]; then
        print_info "Initializing backend package.json..."
        npm init -y
        
        # Update package.json with project details
        npm pkg set name="immigration-backend"
        npm pkg set version="1.0.0"
        npm pkg set description="Immigration Service Management System - Backend"
        npm pkg set main="dist/app.js"
        npm pkg set scripts.dev="nodemon --exec ts-node src/app.ts"
        npm pkg set scripts.build="tsc"
        npm pkg set scripts.start="node dist/app.js"
        npm pkg set scripts.test="jest"
        npm pkg set scripts.test:integration="jest --testPathPattern=integration"
        npm pkg set scripts.lint="eslint src/**/*.ts"
        npm pkg set scripts.migrate:dev="ts-node src/utils/migration.ts"
        npm pkg set scripts.migrate:production="node dist/utils/migration.js"
    fi
    
    # Install dependencies
    print_info "Installing backend dependencies..."
    npm install express cors helmet morgan compression body-parser dotenv
    npm install typeorm pg reflect-metadata
    npm install jsonwebtoken bcryptjs
    npm install redis ioredis
    npm install multer @aws-sdk/client-s3
    npm install joi express-validator
    npm install express-rate-limit
    
    # Install dev dependencies
    print_info "Installing backend dev dependencies..."
    npm install -D typescript @types/node @types/express
    npm install -D @types/cors @types/morgan @types/compression
    npm install -D @types/jsonwebtoken @types/bcryptjs
    npm install -D @types/multer
    npm install -D nodemon ts-node
    npm install -D jest @types/jest ts-jest supertest @types/supertest
    npm install -D eslint @typescript-eslint/parser @typescript-eslint/eslint-plugin
    npm install -D prettier
    
    # Create TypeScript config if not exists
    if [ ! -f "tsconfig.json" ]; then
        print_info "Creating TypeScript configuration..."
        cat > tsconfig.json << 'EOF'
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "commonjs",
    "lib": ["ES2020"],
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true,
    "strictPropertyInitialization": false,
    "types": ["node", "jest"]
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist", "tests"]
}
EOF
        print_success "Created tsconfig.json"
    fi
    
    # Create .env.example
    if [ ! -f ".env.example" ]; then
        print_info "Creating .env.example..."
        cat > .env.example << 'EOF'
# Environment
NODE_ENV=development

# Server
PORT=3001

# Database
DB_HOST=localhost
DB_PORT=5432
DB_USER=dev_user
DB_PASSWORD=dev_password
DB_NAME=immigration_dev

# Redis
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=

# JWT
JWT_SECRET=your_jwt_secret_key_here
JWT_EXPIRES_IN=7d

# Encryption
ENCRYPTION_KEY=your_encryption_key_here

# MinIO (Development)
MINIO_ENDPOINT=localhost
MINIO_PORT=9000
MINIO_ACCESS_KEY=dev_admin
MINIO_SECRET_KEY=dev_password
MINIO_USE_SSL=false

# GCS (Production)
GCS_BUCKET=immigration-documents
GCP_PROJECT_ID=your_project_id
EOF
        print_success "Created .env.example"
    fi
    
    cd ..
}

# Setup frontend
setup_frontend() {
    print_header "Setting Up Frontend"
    
    cd frontend
    
    # Check if package.json exists
    if [ ! -f "package.json" ]; then
        print_info "Creating React application..."
        npx create-react-app . --template typescript --use-npm
    fi
    
    # Install additional dependencies
    print_info "Installing frontend dependencies..."
    npm install antd @ant-design/icons
    npm install axios
    npm install react-router-dom
    npm install zustand immer
    npm install dayjs
    npm install classnames
    npm install react-hook-form @hookform/resolvers yup
    
    # Install dev dependencies
    print_info "Installing frontend dev dependencies..."
    npm install -D @types/react @types/react-dom
    npm install -D @types/react-router-dom
    npm install -D @craco/craco
    npm install -D prettier eslint-config-prettier
    
    # Create .env.example
    if [ ! -f ".env.example" ]; then
        print_info "Creating .env.example..."
        cat > .env.example << 'EOF'
# API Configuration
REACT_APP_API_URL=http://localhost:3001
REACT_APP_API_TIMEOUT=30000

# Feature Flags
REACT_APP_ENABLE_ANALYTICS=false
REACT_APP_ENABLE_DEBUG=true

# Version
REACT_APP_VERSION=$npm_package_version
EOF
        print_success "Created .env.example"
    fi
    
    cd ..
}

# Setup Docker environment
setup_docker() {
    print_header "Setting Up Docker Environment"
    
    # Create docker-compose.dev.yml if not exists
    if [ ! -f "docker-compose.dev.yml" ]; then
        print_info "Creating docker-compose.dev.yml..."
        cat > docker-compose.dev.yml << 'EOF'
version: '3.8'

services:
  postgres-dev:
    image: postgres:15
    container_name: immigration-postgres-dev
    environment:
      POSTGRES_DB: immigration_dev
      POSTGRES_USER: dev_user
      POSTGRES_PASSWORD: dev_password
    ports:
      - "5432:5432"
    volumes:
      - postgres_dev_data:/var/lib/postgresql/data
      - ./database/init.sql:/docker-entrypoint-initdb.d/init.sql
    networks:
      - immigration-dev
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U dev_user"]
      interval: 10s
      timeout: 5s
      retries: 5

  redis-dev:
    image: redis:7-alpine
    container_name: immigration-redis-dev
    ports:
      - "6379:6379"
    networks:
      - immigration-dev
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5
      
  minio-dev:
    image: minio/minio:latest
    container_name: immigration-minio-dev
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: dev_admin
      MINIO_ROOT_PASSWORD: dev_password
    ports:
      - "9000:9000"
      - "9001:9001"
    volumes:
      - minio_dev_data:/data
    networks:
      - immigration-dev
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:9000/minio/health/live"]
      interval: 30s
      timeout: 20s
      retries: 3

volumes:
  postgres_dev_data:
  minio_dev_data:

networks:
  immigration-dev:
    driver: bridge
EOF
        print_success "Created docker-compose.dev.yml"
    fi
    
    # Start Docker services
    print_info "Starting Docker services..."
    docker-compose -f docker-compose.dev.yml up -d
    
    # Wait for services to be ready
    print_info "Waiting for services to be ready..."
    sleep 10
    
    # Check service status
    docker-compose -f docker-compose.dev.yml ps
    
    print_success "Docker services started successfully"
}

# Create initial database schema
setup_database() {
    print_header "Setting Up Database"
    
    # Create init.sql if not exists
    if [ ! -f "database/init.sql" ]; then
        print_info "Creating initial database schema..."
        cat > database/init.sql << 'EOF'
-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Create users table
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255),
    role VARCHAR(50) CHECK (role IN ('customer', 'consultant', 'document_processor', 'manager', 'admin')),
    status VARCHAR(20) CHECK (status IN ('active', 'inactive', 'pending')) DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create customer_profiles table
CREATE TABLE IF NOT EXISTS customer_profiles (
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
    preferred_language VARCHAR(10) DEFAULT 'zh-CN',
    source_channel VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_user FOREIGN KEY (user_id) REFERENCES users(id)
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_customer_profiles_user_id ON customer_profiles(user_id);

-- Create update trigger for updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
EOF
        print_success "Created database schema"
    fi
    
    # Apply schema to database
    print_info "Applying database schema..."
    docker exec -i immigration-postgres-dev psql -U dev_user -d immigration_dev < database/init.sql
    print_success "Database schema applied"
}

# Create environment files
create_env_files() {
    print_header "Creating Environment Files"
    
    # Backend .env
    if [ ! -f "backend/.env" ]; then
        print_info "Creating backend/.env..."
        cp backend/.env.example backend/.env
        print_success "Created backend/.env (please update with your values)"
    fi
    
    # Frontend .env
    if [ ! -f "frontend/.env" ]; then
        print_info "Creating frontend/.env..."
        cp frontend/.env.example frontend/.env
        print_success "Created frontend/.env (please update with your values)"
    fi
}

# Install and run
install_and_run() {
    print_header "Starting Development Servers"
    
    print_info "To start the development servers, run:"
    echo ""
    echo "  Backend:  cd backend && npm run dev"
    echo "  Frontend: cd frontend && npm start"
    echo ""
    print_info "Or use the following commands in separate terminals:"
    echo ""
    echo "  Terminal 1: cd backend && npm run dev"
    echo "  Terminal 2: cd frontend && npm start"
    echo ""
    print_info "Services will be available at:"
    echo "  Frontend: http://localhost:3000"
    echo "  Backend:  http://localhost:3001"
    echo "  MinIO:    http://localhost:9001 (admin/dev_password)"
    echo "  Database: localhost:5432 (dev_user/dev_password)"
    echo "  Redis:    localhost:6379"
}

# Main execution
main() {
    print_header "Immigration System - Development Setup"
    
    check_prerequisites
    create_project_structure
    setup_backend
    setup_frontend
    setup_docker
    setup_database
    create_env_files
    
    print_header "Setup Complete!"
    print_success "Development environment is ready!"
    
    install_and_run
}

# Run main function
main