# Google Cloud Provider Configuration
terraform {
  required_version = ">= 1.0"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 4.84"
    }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

# Variables
variable "project_id" {
  description = "GCP Project ID"
  type        = string
}

variable "region" {
  description = "GCP Region"
  type        = string
  default     = "us-central1"
}

variable "environment" {
  description = "Environment (dev, test, prod)"
  type        = string
  default     = "prod"
}

# Cloud SQL PostgreSQL Instance
resource "google_sql_database_instance" "immigration_db" {
  name             = "immigration-db-${var.environment}"
  database_version = "POSTGRES_15"
  region          = var.region
  deletion_protection = true

  settings {
    tier = var.environment == "prod" ? "db-standard-2" : "db-g1-small"
    
    disk_size = 20
    disk_type = "PD_SSD"
    
    backup_configuration {
      enabled                        = true
      start_time                    = "03:00"
      point_in_time_recovery_enabled = true
      backup_retention_settings {
        retained_backups = 7
      }
    }
    
    ip_configuration {
      ipv4_enabled = true
      authorized_networks {
        name  = "all"
        value = "0.0.0.0/0"
      }
    }
    
    database_flags {
      name  = "log_statement"
      value = "all"
    }
  }
}

# Database
resource "google_sql_database" "immigration_database" {
  name     = "immigration_${var.environment}"
  instance = google_sql_database_instance.immigration_db.name
}

# Database User
resource "google_sql_user" "immigration_user" {
  name     = "immigration_user"
  instance = google_sql_database_instance.immigration_db.name
  password = var.db_password
}

# Redis Instance
resource "google_redis_instance" "immigration_cache" {
  name           = "immigration-cache-${var.environment}"
  tier           = "BASIC"
  memory_size_gb = var.environment == "prod" ? 4 : 1
  region         = var.region
  
  auth_enabled = true
  redis_version = "REDIS_7_0"
}

# Cloud Storage Bucket
resource "google_storage_bucket" "immigration_documents" {
  name     = "immigration-documents-${var.environment}-${random_id.bucket_suffix.hex}"
  location = var.region
  
  versioning {
    enabled = true
  }
  
  lifecycle_rule {
    condition {
      age = 2555 # 7 years in days
    }
    action {
      type = "Delete"
    }
  }
  
  cors {
    origin          = ["*"]
    method          = ["GET", "HEAD", "PUT", "POST", "DELETE"]
    response_header = ["*"]
    max_age_seconds = 3600
  }
}

# Random ID for unique bucket naming
resource "random_id" "bucket_suffix" {
  byte_length = 4
}

# Service Account for Cloud Run services
resource "google_service_account" "immigration_service" {
  account_id   = "immigration-service-${var.environment}"
  display_name = "Immigration Service Account"
  description  = "Service account for Immigration System Cloud Run services"
}

# IAM bindings for service account
resource "google_project_iam_member" "service_account_sql_client" {
  project = var.project_id
  role    = "roles/cloudsql.client"
  member  = "serviceAccount:${google_service_account.immigration_service.email}"
}

resource "google_project_iam_member" "service_account_storage_admin" {
  project = var.project_id
  role    = "roles/storage.objectAdmin"
  member  = "serviceAccount:${google_service_account.immigration_service.email}"
}

resource "google_project_iam_member" "service_account_redis_editor" {
  project = var.project_id
  role    = "roles/redis.editor"
  member  = "serviceAccount:${google_service_account.immigration_service.email}"
}

# Outputs
output "database_connection_name" {
  value = google_sql_database_instance.immigration_db.connection_name
}

output "database_ip" {
  value = google_sql_database_instance.immigration_db.ip_address.0.ip_address
}

output "redis_host" {
  value = google_redis_instance.immigration_cache.host
}

output "redis_port" {
  value = google_redis_instance.immigration_cache.port
}

output "redis_auth_string" {
  value     = google_redis_instance.immigration_cache.auth_string
  sensitive = true
}

output "storage_bucket" {
  value = google_storage_bucket.immigration_documents.name
}

output "service_account_email" {
  value = google_service_account.immigration_service.email
}