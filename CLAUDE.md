# Immigration System - Claude Code Configuration

## Project Overview
Immigration management system with AI integration for document processing and workflow automation.

## Development Rules

### Version Control Requirements
- **MANDATORY**: Initialize Git repository and connect to GitHub remote
- **MANDATORY**: Create initial commit before any development work
- **MANDATORY**: Use semantic commit messages with scope prefixes
- **REQUIRED**: Branch protection for main/master branch
- **REQUIRED**: Pull request workflow for all changes

### Git Workflow Standards
```bash
# Initial setup (REQUIRED)
git add .
git commit -m "feat: initial project structure and documentation"
git remote add origin https://github.com/[username]/immigration-system.git
git push -u origin master

# Daily workflow
git checkout -b feature/[description]
git add [files]
git commit -m "[type]([scope]): [description]"
git push origin feature/[description]
# Create PR via GitHub UI
```

### Commit Message Format
```
[type]([scope]): [description]

[optional body]

🤖 Generated with [Claude Code](https://claude.ai/code)
```

**Types**: feat, fix, docs, style, refactor, test, chore
**Scopes**: backend, frontend, ai, docs, config, deploy

### Quality Gates
- All commits must pass linting and type checking
- No direct commits to master/main branch
- Required PR reviews for production changes
- Automated testing before merge

### Backup and Recovery
- Daily automated backups of development branches
- Git hooks for pre-commit validation
- Remote repository as primary backup strategy

## Testing Commands
```bash
# Run tests before commits
npm test                 # Frontend tests
cd backend && npm test   # Backend tests
docker-compose -f docker-compose.test.yml up  # Integration tests
```

## Build Commands
```bash
# Development
npm run dev              # Frontend development server
cd backend && npm run dev # Backend development server

# Production
npm run build           # Frontend production build
cd backend && npm run build # Backend production build
docker-compose up --build   # Full system build
```

## Deployment Commands
```bash
# Staging deployment
git push origin staging
# GitHub Actions will handle deployment

# Production deployment
git tag v1.0.0
git push origin v1.0.0
# Manual approval required for production
```