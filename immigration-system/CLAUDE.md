# 移民服务系统开发规范 - Claude Code Instructions

## 项目概述
移民服务管理系统是一个基于Node.js + TypeScript + React的全栈应用，专注于提供高质量的移民服务案例管理、文档处理和协作功能。

## 核心开发原则

### 1. 质量优先原则
- **质量 > 效率**: 每个功能都必须保证质量完成，不允许为了效率牺牲质量
- **测试驱动**: 开发和测试必须同步进行，所有功能必须有对应的测试并通过
- **增量开发**: 只完成指定的任务，不进行超额开发，确保每个阶段的质量

### 2. Docker环境规范 🐳

#### **强制要求：所有开发和测试必须使用Docker环境**

本项目严格要求使用Docker作为开发和测试环境，以确保环境一致性和可靠性。

**开发环境容器化要求：**
- **数据库**: 使用Docker PostgreSQL容器 (开发端口: 5432)
- **缓存**: 使用Docker Redis容器 (开发端口: 6379)
- **对象存储**: 使用Docker MinIO容器 (开发端口: 9000)
- **测试环境**: 独立的Docker compose配置 (测试端口: PostgreSQL 5433, Redis 6380)

**禁止的做法：**
❌ 直接连接本地安装的数据库服务  
❌ 使用本地Redis实例  
❌ 跳过Docker环境进行开发或测试  

**必需的Docker配置文件：**
- `docker-compose.yml` - 开发环境配置
- `docker-compose.test.yml` - 测试环境配置
- `Dockerfile` - 应用容器化配置

#### **测试环境Docker规范**

```yaml
# 测试环境必须包含以下服务
services:
  postgres-test:
    image: postgres:15-alpine
    environment:
      POSTGRES_DB: immigration_test
      POSTGRES_USER: test_user
      POSTGRES_PASSWORD: test_password
    ports:
      - "5433:5432"
    
  redis-test:
    image: redis:7-alpine
    ports:
      - "6380:6379"
```

#### **环境配置规范**

```typescript
// src/config/env.ts 必须支持Docker环境
test: {
  database: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5433'), // Docker测试端口
    username: process.env.DB_USER || 'test_user',
    password: process.env.DB_PASSWORD || 'test_password',
    database: process.env.DB_NAME || 'immigration_test',
  }
}
```

#### **测试脚本规范**

```json
{
  "scripts": {
    "test:db:up": "docker-compose -f docker-compose.test.yml up -d",
    "test:db:down": "docker-compose -f docker-compose.test.yml down",
    "test:docker": "npm run test:db:up && npm run test:wait && npm test && npm run test:db:down",
    "test:wait": "wait-port localhost:5433 -t 30000"
  }
}
```

### 3. 技术栈规范

#### 后端技术栈
- **Runtime**: Node.js 18.17.0
- **Framework**: Express.js 4.18.2
- **Language**: TypeScript 5.1.6
- **Database**: PostgreSQL (Docker容器)
- **ORM**: TypeORM 0.3.17
- **Cache**: Redis (Docker容器)
- **Storage**: MinIO (Docker容器)
- **WebSocket**: Socket.io 4.8.1

#### 前端技术栈
- **Framework**: React 18
- **Language**: TypeScript
- **Build Tool**: Vite
- **State Management**: Context API / Zustand
- **UI Framework**: Material-UI / Ant Design
- **HTTP Client**: Axios

### 4. 项目结构规范

```
immigration-system/
├── backend/
│   ├── src/
│   │   ├── models/          # TypeORM实体模型
│   │   ├── services/        # 业务逻辑层
│   │   ├── controllers/     # 控制器层
│   │   ├── routes/          # 路由配置
│   │   ├── middlewares/     # 中间件
│   │   ├── config/          # 配置文件
│   │   ├── tests/           # 测试文件
│   │   └── websocket/       # WebSocket配置
│   ├── docker-compose.yml       # 开发环境Docker配置
│   ├── docker-compose.test.yml  # 测试环境Docker配置
│   └── Dockerfile              # 应用Docker配置
├── frontend/
└── docs/
```

### 5. 开发流程规范

#### 任务开发流程
1. **环境准备**: 启动Docker开发环境
2. **需求分析**: 仔细阅读任务需求文档
3. **设计实现**: 遵循现有架构模式
4. **编码实现**: 按照代码规范编写
5. **测试验证**: 编写并运行测试（使用Docker测试环境）
6. **质量检查**: 运行lint和typecheck
7. **文档更新**: 更新相关实施方案文档

#### 测试规范
- **单元测试**: 每个service都必须有对应的单元测试
- **集成测试**: API端点必须有集成测试覆盖
- **Docker测试**: 所有测试必须在Docker环境中运行
- **测试数据库**: 使用独立的测试数据库容器
- **测试隔离**: 每次测试运行后清理测试数据
- **动态Mock数据**: 测试时，需要模拟预期的工作流进行mock数据的写入，但是绝对禁止使用任何硬编码数据

#### 动态Mock数据规范 🎭

**强制要求：所有测试必须使用动态生成的Mock数据**

本项目严格禁止在测试中使用硬编码数据，必须使用动态Mock数据工厂系统。

**禁止的做法：**
❌ 硬编码用户名（如"张文案"、"李复核"、"John Smith"）  
❌ 硬编码邮箱地址（如"zhang@company.com"、"test@example.com"）  
❌ 硬编码护照号码（如"A1234567"、"G12345678"）  
❌ 硬编码ID（如"user-1"、"case-001"、"annotation-1"）  
❌ 任何其他硬编码的业务数据  

**必需的Mock数据实现：**

```typescript
// ✅ 正确做法：使用动态Mock数据工厂
import { mockDataFactory } from '../services/mockDataFactory';

const testSession = mockDataFactory.generateReviewSession(
  'test-case-001', 
  'test-document-001',
  {
    locale: 'zh-CN',
    userCount: 2,
    annotationCount: 1,
    seed: 'consistent-test-seed'
  }
);
```

**Mock数据工厂核心原则：**
1. **种子一致性**: 相同种子必须生成完全相同的数据
2. **数据变化性**: 不同种子必须生成不同的数据
3. **本地化支持**: 根据locale生成相应语言的数据
4. **真实性模拟**: 生成符合真实业务场景的数据
5. **验证兼容**: 生成的数据必须通过UI配置验证规则

**Mock数据验证要求：**
```typescript
// 验证无硬编码数据
const hardcodedPatterns = [
  '张文案', '李复核', 'John Smith', '约翰·史密斯',
  'A1234567', 'zhang@company.com', 'li@company.com'
];

hardcodedPatterns.forEach(pattern => {
  expect(JSON.stringify(testData)).not.toContain(pattern);
});

// 验证数据一致性
const data1 = mockDataFactory.generateReviewSession('case1', 'doc1', { seed: 'test' });
const data2 = mockDataFactory.generateReviewSession('case1', 'doc1', { seed: 'test' });
expect(data1.formData.applicant_name_en).toBe(data2.formData.applicant_name_en);

// 验证数据有效性
expect(data1.formData.description.length).toBeGreaterThan(50); // 满足UI验证要求
expect(data1.formData.passport_number).toMatch(/^[A-Z0-9]{6,15}$/); // 护照号码格式
```

**测试数据生成策略：**
- **用户数据**: 基于角色和地区动态生成姓名、邮箱
- **表单数据**: 根据申请类型生成详细描述（>50字符）
- **业务数据**: 护照号、申请日期、优先级等按规则生成
- **审核数据**: 动态生成有意义的审核意见和建议

**UI配置对齐要求：**
所有Mock数据生成的字段必须有对应的UI配置验证：

```typescript
// 验证UI配置对齐
const formFields = Object.keys(mockSession.formData);
formFields.forEach(fieldName => {
  const fieldConfig = uiConfigurationService.getFieldConfig(fieldName);
  expect(fieldConfig).toBeDefined();
  expect(fieldConfig?.displayName).toBeDefined();
  expect(fieldConfig?.type).toBeDefined();
  
  // 验证数据通过验证规则
  const validation = uiConfigurationService.validateField(
    fieldName, 
    mockSession.formData[fieldName]
  );
  expect(validation.isValid).toBe(true);
});
```

### 6. 代码质量规范

#### TypeScript严格性检查预防措施 🛡️

**强制要求：TypeScript严格性三重防护体系**

本项目基于2025-08-27实施的TypeScript严格性检查预防措施，建立完整的代码质量保障体系。

**1️⃣ 严格TypeScript配置**

```json
{
  "compilerOptions": {
    "strict": true,                      // 启用所有严格检查
    "noImplicitAny": true,              // 禁止隐式any类型 
    "strictNullChecks": true,           // 严格null检查
    "strictFunctionTypes": true,        // 严格函数类型
    "noImplicitReturns": true,          // 要求明确返回值
    "noFallthroughCasesInSwitch": true, // switch语句安全检查
    "noUncheckedIndexedAccess": true,   // 数组访问安全检查
    "exactOptionalPropertyTypes": true  // 精确可选属性类型
  }
}
```

**2️⃣ ESLint TypeScript规则集**

```javascript
// .eslintrc.js 必须配置
extends: [
  'eslint:recommended',
  'plugin:@typescript-eslint/recommended'  // ⚠️ 关键：TypeScript专用规则
],
rules: {
  '@typescript-eslint/no-explicit-any': 'warn',     // 渐进清理any类型
  '@typescript-eslint/no-unused-vars': ['error', { 'argsIgnorePattern': '^_' }],
  'prefer-const': 'error',                           // 强制使用const
}
```

**3️⃣ CI/CD质量Gates**

- **GitHub Actions**: `.github/workflows/typescript-quality.yml`
- **Pre-commit Hooks**: `.husky/pre-commit`强制类型检查
- **质量门槛**: lint错误>0时构建失败，部署阻断

**TypeScript质量检查脚本：**

```json
{
  "scripts": {
    "typecheck": "tsc --noEmit",                    // TypeScript类型检查
    "typecheck:watch": "tsc --noEmit --watch",      // 监视模式类型检查
    "quality:check": "npm run typecheck && npm run lint",      // 综合质量检查
    "quality:fix": "npm run lint:fix && npm run typecheck",    // 自动修复+验证
    "quality:report": "ts-node src/scripts/typescript-quality-checker.ts"  // 质量报告
  }
}
```

**禁止的做法：**
❌ 使用any类型而不添加类型注释  
❌ 跳过pre-commit hooks提交代码  
❌ 忽略TypeScript类型检查错误  
❌ 在CI/CD中关闭类型检查  
❌ 使用硬编码数据替代类型安全Mock  

**强制要求的做法：**
✅ 每次提交前运行`npm run quality:check`  
✅ 使用实体创建模板 (`templates/entity-creation-template.ts`)  
✅ 遵循类型安全服务层模式  
✅ 所有新代码必须通过严格类型检查  
✅ 使用质量报告工具监控技术债务  

**实体创建严格规范：**

```typescript
// ✅ 强制使用的实体创建模式
@Entity('table_name')
export class EntityName {
  @PrimaryGeneratedColumn('uuid')
  @IsUUID(4)
  id!: string;  // 感叹号表示非空断言

  @Column('varchar', { length: 200, nullable: false })
  @IsString()
  @Length(1, 200)
  title!: string;  // 严格长度验证

  @Column({
    type: 'enum',
    enum: StatusEnum,
    default: StatusEnum.PENDING,
    nullable: false
  })
  @IsEnum(StatusEnum)
  status!: StatusEnum;  // 枚举替代magic strings
}
```

**技术债务预防机制：**

- **自动化监控**: 每日质量指标收集
- **债务量化**: 技术债务分数计算 (0-100)
- **阈值告警**: 债务分数>60触发警告
- **强制清理**: 每月技术债务清理时间
- **培训制度**: 定期TypeScript最佳实践培训

#### 传统TypeScript规范
- 严格的类型检查: `"strict": true`
- 禁止any类型: 除非特殊情况  
- 接口定义: 所有DTO都必须有类型定义
- 枚举使用: 使用const enum优化性能

#### Express.js规范
- 分层架构: Model -> Service -> Controller -> Route
- 错误处理: 统一的错误处理中间件
- 数据验证: 输入数据必须验证
- 安全性: CORS, Helmet, Rate Limiting

#### TypeORM规范
- 实体关系: 正确设置外键关系
- 查询构建: 使用QueryBuilder处理复杂查询
- 事务管理: 关键操作使用事务
- 迁移管理: 数据库变更通过migration管理

### 7. 安全规范

#### 认证授权
- JWT Token认证
- 基于角色的访问控制(RBAC)
- 密码哈希存储(bcryptjs)
- 会话管理

#### 数据安全
- 输入验证和清理
- SQL注入防护
- XSS防护
- CSRF防护

#### API安全
- 速率限制(Rate Limiting)
- CORS配置
- Helmet安全头
- 审计日志

### 8. 性能规范

#### 数据库优化
- 索引策略
- 查询优化
- 连接池配置
- 分页查询

#### 缓存策略
- Redis缓存
- 查询结果缓存
- 会话缓存
- API响应缓存

### 9. 监控和日志

#### 日志规范
- 结构化日志
- 不同级别日志(error, warn, info, debug)
- 敏感信息过滤
- 日志轮转

#### 监控指标
- API响应时间
- 数据库查询性能
- 内存使用情况
- 错误率统计

### 10. 智能端口管理和环境自动化 🤖

#### **一劳永逸的端口冲突解决方案**

本项目集成了完整的智能端口管理系统，彻底解决测试后忘记关闭服务器导致的端口占用问题。

**三层防护体系：**

**1️⃣ 智能启动脚本（推荐使用）**
```bash
# 🚀 智能启动（自动处理所有冲突）
npm run dev:smart     # 开发环境：自动检测+清理+启动
npm run test:smart    # 测试环境：自动测试+清理
npm run dev:stop      # 优雅停止开发环境
npm run test:stop     # 优雅停止测试环境
```

**2️⃣ 主动监控和清理**
```bash
# 🛡️ 后台守护进程（开发期间保持运行）
node scripts/auto-cleanup.js daemon

# 🔍 手动检查和清理
npm run docker:status    # 查看Docker环境状态
npm run port:cleanup dev # 清理开发环境端口冲突  
npm run env:validate     # 验证环境配置完整性
```

**3️⃣ 强制重置（万能解决方案）**
```bash
# 💊 解决所有环境问题
npm run docker:reset     # 完全重置所有环境
npm run docker:cleanup   # 清理项目容器和资源
```

**智能管理功能：**
- ✅ **自动冲突检测**: 启动前检测并清理端口占用
- ✅ **智能进程识别**: 只清理项目进程，保护系统进程
- ✅ **Docker容器管理**: 自动清理孤儿容器和资源泄露
- ✅ **环境配置验证**: 自动验证配置文件完整性和一致性
- ✅ **后台监控**: 守护进程预防性维护，防止问题累积
- ✅ **优雅停止**: 确保资源完全释放，无残留进程

**端口分配策略：**
```yaml
开发环境: postgres:5432, redis:6379, minio:9000-9001, backend:3001
测试环境: postgres:5433, redis:6380, minio:9002-9003, backend:3002
```

**环境配置文件：**
- `.env.docker-dev` - Docker开发环境统一配置
- `.env.docker-test` - Docker测试环境统一配置  
- `scripts/port-manager.js` - 智能端口管理器
- `scripts/docker-cleanup.js` - Docker资源清理器
- `scripts/smart-start.js` - 智能启动管理器
- `scripts/auto-cleanup.js` - 自动清理守护进程

### 11. 部署规范

#### 容器化部署
- Docker多阶段构建
- 最小化镜像体积
- 健康检查配置
- 环境变量管理

#### 生产环境
- 负载均衡
- 数据库主从配置
- SSL/TLS加密
- 备份策略

## 文档要求

### 必需文档
- API文档(OpenAPI/Swagger)
- 数据库设计文档
- 部署指南
- 开发环境搭建指南

### 更新规范
- 每个功能完成后更新对应的实施方案文档
- 保持文档与代码同步
- 记录设计决策和变更原因

## 注意事项

1. **严格遵循Docker环境要求** - 这是不可妥协的原则
2. **智能端口管理强制要求** - 必须使用智能启动脚本，禁止手动Docker Compose命令
3. **动态Mock数据强制要求** - 绝对禁止使用硬编码测试数据，必须使用动态Mock数据工厂
4. **质量检查清单** - 每个PR必须通过所有质量检查
5. **测试覆盖率** - 新功能的测试覆盖率不低于80%
6. **性能基准** - API响应时间不超过200ms
7. **安全审查** - 涉及用户数据的功能必须进行安全审查
8. **Mock数据验证** - 所有Mock数据必须通过无硬编码检查和UI配置验证
9. **错误修正** - 所有测试中发现的错误，都必须找出根本原因，实施永久性地解决方法，不可以为了通过测试而使用临时措施。对于找出的错误，先花费大量时间进行错误原因的分析，直到确认了根本原因再进行修改，不要把大量时间花费在修改上，最后才发现没有修改正确的问题。

### 智能端口管理使用规范

#### **强制要求：必须使用智能启动脚本**

**禁止的做法：**
❌ 直接使用 `docker-compose up` 命令  
❌ 手动启动Docker容器  
❌ 忽略端口冲突警告  
❌ 测试完成后不清理环境  

**正确的做法：**
```bash
# ✅ 开发工作流
npm run dev:smart        # 智能启动，自动处理冲突
npm run dev:logs         # 查看服务日志
npm run dev:stop         # 优雅停止

# ✅ 测试工作流  
npm run test:smart       # 智能测试，完全自动化
npm run test:db:up       # 仅启动测试数据库
npm run test:db:down     # 停止测试数据库

# ✅ 问题排查工作流
npm run docker:status    # 查看环境状态
npm run port:cleanup dev # 解决端口冲突
npm run docker:reset     # 终极解决方案
```

#### **智能管理系统组件**
- **环境配置**: `.env.docker-dev`, `.env.docker-test` 统一配置
- **端口管理器**: `scripts/port-manager.js` 冲突检测和清理
- **Docker清理器**: `scripts/docker-cleanup.js` 容器资源管理
- **智能启动器**: `scripts/smart-start.js` 安全启动流程
- **自动守护进程**: `scripts/auto-cleanup.js` 后台监控维护

### Mock数据质量检查清单
每次提交代码前必须验证：
- ✅ 无硬编码用户名、邮箱、ID等数据
- ✅ Mock数据通过所有UI配置验证规则
- ✅ 相同种子生成相同数据（种子一致性）
- ✅ 不同种子生成不同数据（数据变化性）
- ✅ 本地化数据生成正确（中英文环境）
- ✅ 生成的数据符合真实业务场景
- ✅ 所有测试用例使用动态Mock数据工厂

## 12. 代码质量危机管理 🚨

### **4000个Lint问题案例分析与经验教训**

**案例背景**: 2025-08-26 发现backend项目存在3834个lint问题（3116个错误，718个警告），这是一个典型的技术债务失控案例。

#### **根本原因分析**

**1️⃣ 配置缺陷 - 工具配置错误比没有工具更危险**

```javascript
// ❌ 问题配置（原始）
extends: ['eslint:recommended']  // 缺少TypeScript规则集

// ✅ 正确配置  
extends: [
  'eslint:recommended',
  '@typescript-eslint/recommended'  // 必需的TypeScript规则
]
```

**关键发现**: ESLint只使用了JavaScript规则检查TypeScript代码，导致TypeScript特有问题无法被检测。

**2️⃣ 开发流程系统性缺陷**

```yaml
缺失的质量控制点:
  - pre-commit hooks: "防止问题代码提交"
  - CI/CD质量gates: "自动化质量检查"  
  - 代码审查流程: "人工质量把关"
  - 定期技术债务清理: "主动债务管理"
```

**3️⃣ 技术债务复利效应**

```
任何类型使用模式:
  初期: 5-10个any (快速原型) 
  → 中期: 50-100个any (技术债务累积)
  → 后期: 700+个any (类型安全性崩溃)
  
时间成本递增:
  修复1个any: 2分钟 → 修复700个any: 40+小时
```

#### **修复策略分级系统**

**🔥 Emergency级别 (立即修复)**
- 未使用变量和未定义全局变量
- 控制字符正则表达式错误  
- ESLint配置修复

**⚡ High级别 (本周完成)**  
- 核心模块any类型清理
- 错误处理中的any类型
- 数据库查询结果类型化

**📋 Medium级别 (迭代清理)**
- 控制器中的any类型
- 服务层类型优化
- WebSocket处理器类型化

#### **预防措施制度化**

**强制要求: 质量Gates三重防护**

```yaml
开发阶段防护:
  - pre-commit: "husky + lint-staged强制检查"
  - 开发环境: "实时lint反馈"
  - 代码审查: "人工质量把关"

CI/CD防护:  
  - 构建失败: "lint错误>0时构建失败"
  - 部署阻断: "类型检查失败阻止部署"
  - 质量报告: "技术债务指标监控"

运营防护:
  - 定期审计: "每周技术债务评估"
  - 清理任务: "每月强制清理时间"  
  - 团队培训: "TypeScript最佳实践培训"
```

#### **经验教训总结**

**1. 配置管理教训**
- ⚠️ **配置不当比没有配置更危险** - 错误的配置给团队虚假安全感
- ✅ **使用官方推荐配置** - TypeScript项目必须使用@typescript-eslint/recommended
- ✅ **配置要定期审计** - 工具配置需要随项目发展而更新

**2. 技术债务管理教训**  
- ⚠️ **技术债务有复利效应** - 小问题不处理会指数级增长
- ✅ **技术债务要量化管理** - 建立指标监控和清理计划
- ✅ **预防胜于治疗** - 在开发流程中内建质量控制

**3. 团队协作教训**
- ⚠️ **缺乏质量标准执行** - 有标准不执行等于没有标准
- ✅ **自动化质量检查** - 人工审查必须辅以自动化工具
- ✅ **持续教育必要** - 团队需要定期技能更新和最佳实践培训

**4. 项目管理教训**
- ⚠️ **质量问题会加速累积** - 忽视小问题会导致大危机
- ✅ **质量投入有长期收益** - 早期质量投入能避免后期重构成本
- ✅ **工程文化很重要** - 团队需要建立质量优先的工程文化

#### **行动计划检查清单**

**立即行动 (本周)**:
- ✅ 修复ESLint配置添加TypeScript规则集
- ✅ 设置pre-commit hooks防止问题代码提交  
- ✅ 建立CI/CD质量gates
- ✅ 实施TypeScript严格性检查预防措施
- ⬜ 批量修复critical errors（目标: 0个error）

**短期改进 (本月)**:
- ✅ 制定TypeScript最佳实践指南
- ✅ 建立技术债务监控指标
- ✅ 创建实体创建模板和工具
- ⬜ 实施代码审查流程
- ⬜ 团队TypeScript培训

**长期改进 (持续)**:
- ⬜ 定期技术债务清理
- ⬜ 质量指标持续监控
- ⬜ 工程文化建设
- ⬜ 自动化质量保障体系

---

**最后更新**: 2025-08-27  
**版本**: 1.3  
**更新内容**: 实施TypeScript严格性检查预防措施，添加三重防护体系  
**适用于**: 移民服务系统所有开发阶段