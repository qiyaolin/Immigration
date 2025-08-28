# Production Dockerfile for Frontend Service

# Build stage
FROM node:18-alpine AS builder

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci --only=production && \
    npm install --save-dev typescript @types/react @types/react-dom

# Copy source code
COPY . .

# Build arguments for environment variables
ARG REACT_APP_API_URL
ARG BUILD_DATE
ARG VCS_REF

# Set environment variables for build
ENV REACT_APP_API_URL=$REACT_APP_API_URL
ENV BUILD_DATE=$BUILD_DATE
ENV VCS_REF=$VCS_REF

# Build the application
RUN npm run build

# Production stage with Nginx
FROM nginx:1.25-alpine

# Install curl for health checks
RUN apk add --no-cache curl

# Remove default nginx config
RUN rm -rf /etc/nginx/conf.d/*

# Copy custom nginx config
COPY deployment/nginx/nginx.prod.conf /etc/nginx/conf.d/default.conf

# Copy built application from builder
COPY --from=builder /app/build /usr/share/nginx/html

# Add non-root user
RUN addgroup -g 1001 -S nginx-group && \
    adduser -S nginx-user -u 1001 -G nginx-group

# Set correct permissions
RUN chown -R nginx-user:nginx-group /usr/share/nginx/html && \
    chown -R nginx-user:nginx-group /var/cache/nginx && \
    chown -R nginx-user:nginx-group /var/log/nginx && \
    touch /var/run/nginx.pid && \
    chown nginx-user:nginx-group /var/run/nginx.pid

# Create nginx config for non-root user
RUN sed -i 's/user nginx;/user nginx-user;/' /etc/nginx/nginx.conf

# Expose port
EXPOSE 80

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD curl -f http://localhost/health || exit 1

# Labels for metadata
LABEL org.opencontainers.image.created=$BUILD_DATE \
      org.opencontainers.image.revision=$VCS_REF \
      org.opencontainers.image.title="Immigration System Frontend" \
      org.opencontainers.image.description="Frontend service for Immigration Management System"

# Start nginx
CMD ["nginx", "-g", "daemon off;"]