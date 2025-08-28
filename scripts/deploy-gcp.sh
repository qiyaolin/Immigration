#!/bin/bash

# =============================================================================
# GCP Deployment Script
# Description: Automated deployment script for Google Cloud Platform
# Usage: ./deploy-gcp.sh [environment] [action]
# Environments: staging, production
# Actions: deploy, rollback, status
# =============================================================================

set -e

# Color codes for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Configuration
PROJECT_ID=${GCP_PROJECT_ID:-"immigration-system"}
REGION=${GCP_REGION:-"us-central1"}
BACKEND_SERVICE="immigration-backend"
FRONTEND_SERVICE="immigration-frontend"

# Function to print colored output
print_status() {
    echo -e "${GREEN}[✓]${NC} $1"
}

print_error() {
    echo -e "${RED}[✗]${NC} $1"
    exit 1
}

print_warning() {
    echo -e "${YELLOW}[!]${NC} $1"
}

# Function to check prerequisites
check_prerequisites() {
    print_status "Checking prerequisites..."
    
    # Check if gcloud is installed
    if ! command -v gcloud &> /dev/null; then
        print_error "gcloud CLI is not installed. Please install it first."
    fi
    
    # Check if authenticated
    if ! gcloud auth list --filter=status:ACTIVE --format="value(account)" &> /dev/null; then
        print_error "Not authenticated with gcloud. Please run 'gcloud auth login'"
    fi
    
    # Check if project is set
    CURRENT_PROJECT=$(gcloud config get-value project 2>/dev/null)
    if [ -z "$CURRENT_PROJECT" ]; then
        print_error "No GCP project set. Please run 'gcloud config set project PROJECT_ID'"
    fi
    
    print_status "Prerequisites check completed"
}

# Function to build and push Docker images
build_and_push_images() {
    local ENV=$1
    local TAG=${2:-$(git rev-parse --short HEAD)}
    
    print_status "Building Docker images for $ENV environment..."
    
    # Configure Docker for GCR
    gcloud auth configure-docker gcr.io --quiet
    
    # Build Backend
    print_status "Building backend image..."
    docker build \
        -t gcr.io/${PROJECT_ID}/${BACKEND_SERVICE}:${TAG} \
        -t gcr.io/${PROJECT_ID}/${BACKEND_SERVICE}:${ENV} \
        -f backend/Dockerfile \
        --build-arg NODE_ENV=${ENV} \
        ./backend
    
    # Build Frontend
    print_status "Building frontend image..."
    docker build \
        -t gcr.io/${PROJECT_ID}/${FRONTEND_SERVICE}:${TAG} \
        -t gcr.io/${PROJECT_ID}/${FRONTEND_SERVICE}:${ENV} \
        -f frontend/Dockerfile \
        --build-arg REACT_APP_API_URL=${API_URL} \
        ./frontend
    
    # Push images
    print_status "Pushing images to Container Registry..."
    docker push gcr.io/${PROJECT_ID}/${BACKEND_SERVICE}:${TAG}
    docker push gcr.io/${PROJECT_ID}/${BACKEND_SERVICE}:${ENV}
    docker push gcr.io/${PROJECT_ID}/${FRONTEND_SERVICE}:${TAG}
    docker push gcr.io/${PROJECT_ID}/${FRONTEND_SERVICE}:${ENV}
    
    print_status "Images built and pushed successfully"
}

# Function to run database migrations
run_migrations() {
    local ENV=$1
    
    print_status "Running database migrations for $ENV..."
    
    # Get Cloud SQL instance connection name
    INSTANCE_CONNECTION=$(gcloud sql instances describe immigration-db \
        --format="value(connectionName)")
    
    # Run migrations using Cloud SQL Proxy
    docker run --rm \
        -e NODE_ENV=${ENV} \
        -e DATABASE_URL="postgresql://${DB_USER}:${DB_PASSWORD}@localhost:5432/${DB_NAME}" \
        gcr.io/${PROJECT_ID}/${BACKEND_SERVICE}:${ENV} \
        npm run migrate:production
    
    print_status "Migrations completed successfully"
}

# Function to deploy services to Cloud Run
deploy_services() {
    local ENV=$1
    local TAG=${2:-$(git rev-parse --short HEAD)}
    
    print_status "Deploying services to Cloud Run ($ENV)..."
    
    # Set environment-specific variables
    if [ "$ENV" == "production" ]; then
        MIN_INSTANCES=2
        MAX_INSTANCES=100
        CPU_BACKEND=2
        MEMORY_BACKEND="4Gi"
        CPU_FRONTEND=1
        MEMORY_FRONTEND="2Gi"
    else
        MIN_INSTANCES=1
        MAX_INSTANCES=10
        CPU_BACKEND=1
        MEMORY_BACKEND="2Gi"
        CPU_FRONTEND=1
        MEMORY_FRONTEND="1Gi"
    fi
    
    # Deploy Backend
    print_status "Deploying backend service..."
    gcloud run deploy ${BACKEND_SERVICE} \
        --image gcr.io/${PROJECT_ID}/${BACKEND_SERVICE}:${TAG} \
        --platform managed \
        --region ${REGION} \
        --allow-unauthenticated \
        --cpu ${CPU_BACKEND} \
        --memory ${MEMORY_BACKEND} \
        --min-instances ${MIN_INSTANCES} \
        --max-instances ${MAX_INSTANCES} \
        --timeout 300 \
        --concurrency 100 \
        --service-account backend-sa@${PROJECT_ID}.iam.gserviceaccount.com \
        --set-env-vars NODE_ENV=${ENV} \
        --set-secrets "DB_PASSWORD=db-password:latest,JWT_SECRET=jwt-secret:latest,ENCRYPTION_KEY=encryption-key:latest" \
        --add-cloudsql-instances ${PROJECT_ID}:${REGION}:immigration-db \
        --tag ${ENV} \
        --quiet
    
    # Deploy Frontend
    print_status "Deploying frontend service..."
    gcloud run deploy ${FRONTEND_SERVICE} \
        --image gcr.io/${PROJECT_ID}/${FRONTEND_SERVICE}:${TAG} \
        --platform managed \
        --region ${REGION} \
        --allow-unauthenticated \
        --cpu ${CPU_FRONTEND} \
        --memory ${MEMORY_FRONTEND} \
        --min-instances ${MIN_INSTANCES} \
        --max-instances ${MAX_INSTANCES} \
        --timeout 60 \
        --concurrency 200 \
        --tag ${ENV} \
        --quiet
    
    print_status "Services deployed successfully"
}

# Function to update traffic routing
update_traffic() {
    local ENV=$1
    local PERCENTAGE=${2:-100}
    
    print_status "Updating traffic routing ($PERCENTAGE% to $ENV)..."
    
    # Update backend traffic
    gcloud run services update-traffic ${BACKEND_SERVICE} \
        --region ${REGION} \
        --to-tags ${ENV}=${PERCENTAGE} \
        --quiet
    
    # Update frontend traffic
    gcloud run services update-traffic ${FRONTEND_SERVICE} \
        --region ${REGION} \
        --to-tags ${ENV}=${PERCENTAGE} \
        --quiet
    
    print_status "Traffic routing updated successfully"
}

# Function to run health checks
run_health_checks() {
    local ENV=$1
    
    print_status "Running health checks..."
    
    # Get service URLs
    BACKEND_URL=$(gcloud run services describe ${BACKEND_SERVICE} \
        --region ${REGION} \
        --format "value(status.url)")
    
    FRONTEND_URL=$(gcloud run services describe ${FRONTEND_SERVICE} \
        --region ${REGION} \
        --format "value(status.url)")
    
    # Check backend health
    if curl -f "${BACKEND_URL}/health" &> /dev/null; then
        print_status "Backend health check passed"
    else
        print_error "Backend health check failed"
    fi
    
    # Check frontend
    if curl -f "${FRONTEND_URL}" &> /dev/null; then
        print_status "Frontend health check passed"
    else
        print_error "Frontend health check failed"
    fi
}

# Function to rollback deployment
rollback_deployment() {
    local ENV=$1
    
    print_status "Rolling back deployment for $ENV..."
    
    # Get previous revisions
    BACKEND_PREV=$(gcloud run revisions list \
        --service ${BACKEND_SERVICE} \
        --region ${REGION} \
        --format "value(name)" \
        --limit 2 | tail -n 1)
    
    FRONTEND_PREV=$(gcloud run revisions list \
        --service ${FRONTEND_SERVICE} \
        --region ${REGION} \
        --format "value(name)" \
        --limit 2 | tail -n 1)
    
    # Rollback traffic
    gcloud run services update-traffic ${BACKEND_SERVICE} \
        --region ${REGION} \
        --to-revisions ${BACKEND_PREV}=100 \
        --quiet
    
    gcloud run services update-traffic ${FRONTEND_SERVICE} \
        --region ${REGION} \
        --to-revisions ${FRONTEND_PREV}=100 \
        --quiet
    
    print_status "Rollback completed successfully"
}

# Function to show deployment status
show_status() {
    print_status "Deployment Status:"
    
    echo -e "\n${GREEN}Backend Service:${NC}"
    gcloud run services describe ${BACKEND_SERVICE} \
        --region ${REGION} \
        --format "table(status.url, spec.template.spec.containers[0].image)"
    
    echo -e "\n${GREEN}Frontend Service:${NC}"
    gcloud run services describe ${FRONTEND_SERVICE} \
        --region ${REGION} \
        --format "table(status.url, spec.template.spec.containers[0].image)"
    
    echo -e "\n${GREEN}Traffic Allocation:${NC}"
    gcloud run services describe ${BACKEND_SERVICE} \
        --region ${REGION} \
        --format "table(spec.traffic[].tag, spec.traffic[].percent)"
}

# Function to clean up old images
cleanup_images() {
    print_status "Cleaning up old container images..."
    
    # Keep only last 5 images for each service
    for SERVICE in ${BACKEND_SERVICE} ${FRONTEND_SERVICE}; do
        gcloud container images list-tags gcr.io/${PROJECT_ID}/${SERVICE} \
            --limit 999 \
            --sort-by ~TIMESTAMP \
            --format "get(digest)" | \
            tail -n +6 | \
            xargs -I {} gcloud container images delete \
                "gcr.io/${PROJECT_ID}/${SERVICE}@{}" --quiet --force-delete-tags || true
    done
    
    print_status "Image cleanup completed"
}

# Main deployment function
deploy() {
    local ENV=$1
    local TAG=${2:-$(git rev-parse --short HEAD)}
    
    print_status "Starting deployment to $ENV environment..."
    
    # Set environment-specific API URL
    if [ "$ENV" == "production" ]; then
        export API_URL="https://api.immigration.com"
    else
        export API_URL="https://staging-api.immigration.com"
    fi
    
    # Execute deployment steps
    check_prerequisites
    build_and_push_images $ENV $TAG
    run_migrations $ENV
    deploy_services $ENV $TAG
    
    # Gradual traffic rollout for production
    if [ "$ENV" == "production" ]; then
        print_status "Starting gradual rollout..."
        update_traffic $ENV 10
        sleep 30
        run_health_checks $ENV
        
        update_traffic $ENV 50
        sleep 30
        run_health_checks $ENV
        
        update_traffic $ENV 100
    else
        update_traffic $ENV 100
    fi
    
    run_health_checks $ENV
    cleanup_images
    
    print_status "Deployment completed successfully!"
    show_status
}

# Parse command line arguments
ENVIRONMENT=${1:-staging}
ACTION=${2:-deploy}

# Validate environment
if [[ ! "$ENVIRONMENT" =~ ^(staging|production)$ ]]; then
    print_error "Invalid environment. Use 'staging' or 'production'"
fi

# Execute action
case $ACTION in
    deploy)
        deploy $ENVIRONMENT
        ;;
    rollback)
        rollback_deployment $ENVIRONMENT
        ;;
    status)
        show_status
        ;;
    *)
        print_error "Invalid action. Use 'deploy', 'rollback', or 'status'"
        ;;
esac