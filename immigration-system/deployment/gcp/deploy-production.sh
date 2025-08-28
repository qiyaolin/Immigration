#!/bin/bash

# Production Deployment Script for Google Cloud
# This script sets up the complete production environment

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Configuration
PROJECT_ID=${GCP_PROJECT_ID:-""}
REGION=${GCP_REGION:-"us-central1"}
ENVIRONMENT="prod"

echo -e "${GREEN}🚀 Starting Immigration System Production Deployment${NC}"

# Verify prerequisites
echo -e "${YELLOW}📋 Verifying prerequisites...${NC}"

if [ -z "$PROJECT_ID" ]; then
    echo -e "${RED}❌ Error: GCP_PROJECT_ID environment variable not set${NC}"
    exit 1
fi

if ! command -v gcloud &> /dev/null; then
    echo -e "${RED}❌ Error: gcloud CLI not installed${NC}"
    exit 1
fi

if ! command -v terraform &> /dev/null; then
    echo -e "${RED}❌ Error: terraform not installed${NC}"
    exit 1
fi

# Check if user is authenticated
if ! gcloud auth list --filter=status:ACTIVE --format="value(account)" | grep -q "@"; then
    echo -e "${RED}❌ Error: Not authenticated with gcloud. Run 'gcloud auth login'${NC}"
    exit 1
fi

echo -e "${GREEN}✅ Prerequisites verified${NC}"

# Set project
echo -e "${YELLOW}🔧 Setting up GCP project...${NC}"
gcloud config set project $PROJECT_ID

# Enable required APIs
echo -e "${YELLOW}🔌 Enabling required GCP APIs...${NC}"
gcloud services enable \
    cloudbuild.googleapis.com \
    run.googleapis.com \
    sql-component.googleapis.com \
    sqladmin.googleapis.com \
    redis.googleapis.com \
    storage-component.googleapis.com \
    secretmanager.googleapis.com \
    cloudresourcemanager.googleapis.com

# Initialize Terraform
echo -e "${YELLOW}🏗️  Initializing infrastructure with Terraform...${NC}"
cd terraform

if [ ! -f "terraform.tfvars" ]; then
    echo -e "${RED}❌ Error: terraform.tfvars not found. Copy from terraform.tfvars.example and configure${NC}"
    exit 1
fi

terraform init
terraform plan -var="project_id=$PROJECT_ID" -var="environment=$ENVIRONMENT"

echo -e "${YELLOW}⚠️  Review the Terraform plan above. Continue with infrastructure creation? (y/N)${NC}"
read -r response
if [[ ! "$response" =~ ^([yY][eE][sS]|[yY])$ ]]; then
    echo -e "${YELLOW}⏹️  Deployment cancelled${NC}"
    exit 0
fi

terraform apply -var="project_id=$PROJECT_ID" -var="environment=$ENVIRONMENT" -auto-approve

echo -e "${GREEN}✅ Infrastructure created successfully${NC}"

# Extract infrastructure outputs
DB_CONNECTION_NAME=$(terraform output -raw database_connection_name)
REDIS_HOST=$(terraform output -raw redis_host)
REDIS_PORT=$(terraform output -raw redis_port)
GCS_BUCKET=$(terraform output -raw storage_bucket)
SERVICE_ACCOUNT=$(terraform output -raw service_account_email)

cd ..

# Create secrets in Secret Manager
echo -e "${YELLOW}🔐 Creating secrets in Secret Manager...${NC}"

# Check if secrets exist, create if not
secrets=("db-password" "jwt-secret" "redis-password" "encryption-key")
for secret in "${secrets[@]}"; do
    if ! gcloud secrets describe $secret &>/dev/null; then
        echo -e "${YELLOW}Creating secret: $secret${NC}"
        echo "PLEASE_REPLACE_WITH_ACTUAL_VALUE" | gcloud secrets create $secret --data-file=-
        echo -e "${RED}⚠️  Please update secret '$secret' with actual value:${NC}"
        echo "   gcloud secrets versions add $secret --data-file=-"
    else
        echo -e "${GREEN}✅ Secret '$secret' already exists${NC}"
    fi
done

# Build and deploy using Cloud Build
echo -e "${YELLOW}🔨 Building and deploying application...${NC}"

# Submit build
gcloud builds submit \
    --config=cloudbuild.yaml \
    --substitutions=_DB_CONNECTION_NAME="$DB_CONNECTION_NAME",_REDIS_IP="$REDIS_HOST",_SERVICE_ACCOUNT="$SERVICE_ACCOUNT" \
    ../..

echo -e "${GREEN}🎉 Deployment completed successfully!${NC}"

# Output important information
echo -e "${YELLOW}📝 Important Information:${NC}"
echo "Database Connection: $DB_CONNECTION_NAME"
echo "Redis Host: $REDIS_HOST:$REDIS_PORT"
echo "Storage Bucket: $GCS_BUCKET"
echo "Service Account: $SERVICE_ACCOUNT"

echo -e "${YELLOW}🔐 Remember to update these secrets with actual values:${NC}"
for secret in "${secrets[@]}"; do
    echo "  - $secret"
done

echo -e "${YELLOW}🌐 Access your application at:${NC}"
echo "Backend: https://immigration-backend-$REGION-$PROJECT_ID.a.run.app"
echo "Frontend: https://immigration-frontend-$REGION-$PROJECT_ID.a.run.app"

echo -e "${GREEN}✅ Production deployment setup complete!${NC}"