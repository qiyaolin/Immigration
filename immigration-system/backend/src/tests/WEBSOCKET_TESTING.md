# WebSocket实时协作功能测试指南

## 概述

本文档描述了移民服务系统WebSocket实时协作功能的完整测试套件，包括连接稳定性、性能验证和多用户协作场景测试。

## 测试文件结构

```
src/tests/
├── websocket.test.ts                    # 基础WebSocket服务器测试
├── websocket.integration.test.ts       # WebSocket集成测试
├── websocket.foundation.test.ts        # WebSocket基础功能测试
├── websocket.realtime-collaboration.test.ts  # 实时协作功能测试 (新增)
├── websocket.performance.test.ts       # 性能和稳定性测试 (新增)
├── websocket.validation.test.ts        # 完整验证测试套件 (新增)
└── utils/
    └── websocket-test-runner.ts        # WebSocket测试运行器工具 (新增)
```

## 测试分类

### 1. 基础功能测试 (`websocket.foundation.test.ts`)
- SocketServer实例创建验证
- 基本方法可用性检查
- 服务器启动和配置验证
- Socket事件类型定义验证

### 2. 集成测试 (`websocket.integration.test.ts`)
- 完整的连接-认证-操作-断开生命周期
- 多用户会话管理
- 字段锁定和更新机制
- 错误处理和恢复

### 3. 实时协作测试 (`websocket.realtime-collaboration.test.ts`) 🆕
- **多用户并发场景**:
  - 同时加入会话
  - 并发字段操作
  - 实时更新广播
  - 参与者管理

- **连接稳定性测试**:
  - 网络中断和重连
  - 连接池管理
  - 资源清理验证

- **性能验证**:
  - 高频更新处理
  - 响应时间监控
  - 内存使用分析

### 4. 性能和稳定性测试 (`websocket.performance.test.ts`) 🆕
- **连接性能测试**:
  - 并发连接建立时间
  - 认证效率验证
  - 传输层性能对比

- **协作工作流性能**:
  - 完整工作流响应时间
  - 持续负载下的性能
  - 内存泄漏检测

- **稳定性验证**:
  - 网络中断模拟
  - 并发会话压力测试
  - 资源管理验证

### 5. 验证测试套件 (`websocket.validation.test.ts`) 🆕
- **功能完整性验证**
- **生产环境就绪检查**
- **跨组件集成验证**
- **最终验证报告生成**

## 运行测试

### 快速测试
```bash
# 运行所有WebSocket测试
npm run test:websocket

# 运行特定测试类型
npm run test:websocket:collaboration    # 实时协作测试
npm run test:websocket:performance     # 性能测试
```

### 完整测试流程
```bash
# 完整WebSocket测试流程(推荐)
npm run test:websocket:all

# 等价于:
npm run test:db:up && npm run test:wait && npm run test:websocket && npm run test:db:down
```

### 交互式测试工具
```bash
# 使用测试运行器进行手动测试
npm run test:websocket:runner

# 或指定测试配置
npm run test:websocket:runner quick        # 快速测试(3用户,10秒)
npm run test:websocket:runner comprehensive # 全面测试(10用户,30秒)
npm run test:websocket:runner production   # 生产级测试(50用户,5分钟)
```

## 测试配置

### 环境要求
- Docker环境(postgres-test, redis-test)
- Node.js 18.17.0
- Socket.io 4.8.1
- Jest测试框架

### 环境变量
```bash
# 测试环境配置
DB_HOST=localhost
DB_PORT=5433
DB_USER=test_user  
DB_PASSWORD=test_password
DB_NAME=immigration_test
JWT_SECRET=test-secret
```

### 测试数据
所有测试都使用动态生成的测试数据，严格遵循项目的Mock数据规范:
- ✅ 无硬编码用户数据
- ✅ 动态生成测试用户和案例
- ✅ 自动清理测试数据
- ✅ 隔离的测试环境

## 测试运行器工具详解

### WebSocketTestRunner类
提供程序化的WebSocket性能和稳定性测试能力。

#### 配置选项
```typescript
interface TestConfig {
  userCount: number;              // 测试用户数量
  operationsPerUser: number;      // 每用户操作次数
  testDuration: number;           // 测试持续时间(秒)
  serverUrl?: string;             // 服务器URL(可选)
  enableLogging: boolean;         // 启用日志输出
  testScenarios: TestScenario[];  // 测试场景配置
}
```

#### 测试场景类型
- **connection**: 连接性能和稳定性
- **collaboration**: 多用户协作功能
- **performance**: 响应时间和吞吐量
- **stability**: 长期稳定性和恢复能力

#### 使用示例
```typescript
import { WebSocketTestRunner, defaultTestConfigs } from './utils/websocket-test-runner';

// 使用预定义配置
await runWebSocketTests('quick');

// 自定义配置
const runner = new WebSocketTestRunner({
  userCount: 5,
  operationsPerUser: 10,
  testDuration: 30,
  enableLogging: true,
  testScenarios: [
    { name: 'Custom Test', type: 'collaboration', enabled: true }
  ]
});

await runner.initialize();
const results = await runner.runTests();
console.log(runner.generateReport());
await runner.cleanup();
```

## 性能基准和期望

### 连接性能
- **连接建立时间**: < 2秒 (平均)
- **认证时间**: < 1秒 (包含在连接时间内)
- **并发连接**: 支持20+并发连接
- **连接成功率**: > 90%

### 操作性能  
- **会话加入**: < 500ms
- **字段锁定**: < 300ms
- **字段更新**: < 400ms
- **数据同步**: < 600ms
- **心跳响应**: < 100ms

### 稳定性指标
- **重连成功率**: > 80%
- **数据一致性**: 100%
- **内存稳定性**: 内存增长 < 20MB (长期运行)
- **错误恢复**: < 20% 错误率

### 协作功能
- **多用户会话**: 支持5+并发用户
- **字段冲突处理**: 自动检测和通知
- **实时同步**: < 100ms 延迟
- **会话清理**: 自动过期清理(30分钟)

## 前端测试

### React组件测试 (`frontend/src/tests/websocket.realtime.test.tsx`)
- useWebSocket Hook功能验证
- 协作工作流UI测试
- 错误处理和恢复UI
- 多用户场景模拟

### WebSocket监控组件 (`frontend/src/components/WebSocketMonitor.tsx`)
- 实时连接状态监控
- 性能指标可视化
- 事件日志跟踪
- 交互式测试工具

## 故障排除

### 常见问题

#### 1. 测试数据库连接失败
```bash
# 检查Docker服务状态
npm run docker:status

# 重启测试环境
npm run test:db:down && npm run test:db:up && npm run test:wait
```

#### 2. WebSocket连接超时
```bash
# 检查端口占用
npm run port:check

# 清理端口冲突
npm run port:cleanup
```

#### 3. JWT认证失败
- 确保测试环境中设置了正确的JWT_SECRET
- 检查用户数据是否正确创建

#### 4. 内存泄漏警告
- 检查测试后是否正确断开所有连接
- 运行完整的清理脚本: `npm run docker:cleanup`

### 调试模式
```bash
# 启用详细日志
NODE_ENV=development npm run test:websocket

# 运行单个测试文件
npm test -- src/tests/websocket.realtime-collaboration.test.ts --verbose
```

## 集成CI/CD

### 测试管道集成
```yaml
# GitHub Actions 示例
- name: WebSocket Integration Tests
  run: |
    npm run test:db:up
    npm run test:wait
    npm run test:websocket
    npm run test:db:down
```

### 性能监控
建议在CI/CD中添加性能监控，当测试性能低于基准时发出警告:

```bash
# 性能监控脚本
npm run test:websocket:performance 2>&1 | grep "Performance:" | tee performance.log
```

## 生产环境建议

### 监控配置
1. 启用WebSocket连接监控
2. 配置性能指标收集
3. 设置告警阈值
4. 实施自动故障恢复

### 扩展性配置
1. 配置Redis集群用于会话存储
2. 实施负载均衡和多实例部署
3. 配置CDN支持WebSocket
4. 优化数据库连接池

## 贡献指南

### 添加新测试
1. 遵循现有测试命名规范
2. 使用动态Mock数据(禁止硬编码)
3. 确保测试隔离和清理
4. 添加性能和稳定性验证
5. 更新本文档

### 测试最佳实践
1. **隔离**: 每个测试独立运行，不依赖其他测试
2. **清理**: 测试后完全清理资源和连接
3. **超时**: 所有异步操作设置合理超时
4. **错误处理**: 妥善处理网络和认证错误
5. **性能**: 监控测试本身的性能影响

---

**最后更新**: 2025-08-26
**版本**: 1.0.0  
**测试覆盖率**: WebSocket功能 95%+
**适用环境**: 开发、测试、生产前验证