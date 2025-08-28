# AI Chat Interface 组件

## 概述

AIChatInterface 是一个功能完整的智能对话组件，专为移民服务系统的表格填写场景设计。

## 主要特性

- ✅ **自然语言对话界面** - 支持用户与AI进行自然语言交互
- ✅ **实时消息流显示** - 实时显示对话历史和消息状态
- ✅ **WebSocket 实时通信** - 基于Socket.io的实时双向通信
- ✅ **表单数据动态更新** - AI自动解析用户输入并更新表单字段
- ✅ **响应式设计** - 适配不同屏幕尺寸，提供优秀的移动端体验
- ✅ **可访问性支持** - 完整的键盘导航和屏幕阅读器支持
- ✅ **错误处理和状态管理** - 完善的连接状态显示和错误恢复机制

## 安装和使用

### 基本使用

```tsx
import React from 'react';
import AIChatInterface from './components/ai/AIChatInterface';
import type { ChatMessage, FormUpdate } from './types/ai';

function MyForm() {
  const handleMessage = (message: ChatMessage) => {
    console.log('新消息:', message);
  };

  const handleFormUpdate = (updates: FormUpdate[]) => {
    console.log('表单更新:', updates);
    // 更新表单状态
    updates.forEach(update => {
      setFormData(prev => ({
        ...prev,
        [update.field]: update.value
      }));
    });
  };

  return (
    <AIChatInterface
      conversationId="form-001"
      formType="study_permit"
      onMessage={handleMessage}
      onFormUpdate={handleFormUpdate}
    />
  );
}
```

### 高级配置

```tsx
<AIChatInterface
  conversationId="advanced-form-001"
  formType="work_permit"
  onMessage={handleMessage}
  onFormUpdate={handleFormUpdate}
  disabled={false}
  placeholder="请输入您的问题或需要填写的信息..."
  maxHeight={600}
  initialMessage="您好！我是专业的工作许可申请助手。"
/>
```

## Props 说明

| 属性名 | 类型 | 必需 | 默认值 | 说明 |
|--------|------|------|-------|------|
| `conversationId` | `string` | ✅ | - | 对话唯一标识符 |
| `formType` | `string` | ✅ | - | 表单类型（如 study_permit, work_permit 等） |
| `onMessage` | `(message: ChatMessage) => void` | ❌ | - | 消息回调函数 |
| `onFormUpdate` | `(updates: FormUpdate[]) => void` | ❌ | - | 表单更新回调函数 |
| `disabled` | `boolean` | ❌ | `false` | 是否禁用组件 |
| `placeholder` | `string` | ❌ | 默认占位符文本 | 输入框占位符 |
| `maxHeight` | `number` | ❌ | `400` | 组件最大高度（像素） |
| `initialMessage` | `string` | ❌ | 默认欢迎消息 | 初始AI消息 |

## 类型定义

### ChatMessage
```typescript
interface ChatMessage {
  id: string;
  type: 'user' | 'ai' | 'system';
  content: string;
  timestamp: Date;
  status?: 'sending' | 'sent' | 'error';
  metadata?: {
    formUpdates?: Record<string, any>;
    confidence?: number;
    sources?: string[];
  };
}
```

### FormUpdate
```typescript
interface FormUpdate {
  field: string;
  value: any;
  confidence: number;
  source: 'ai' | 'user';
  timestamp: Date;
  validationStatus?: 'valid' | 'invalid' | 'warning';
  errorMessage?: string;
}
```

## 功能特性详解

### 1. 智能对话交互

组件支持自然语言输入，用户可以通过对话的方式提供信息：

```
用户: "我叫张三，护照号是G12345678，想申请学习许可"
AI: "好的，我已经记录了您的姓名和护照号。请告诉我您计划在哪所学校学习？"
```

### 2. 实时表单更新

AI会自动解析用户输入中的关键信息，并实时更新相关表单字段：

- 姓名提取：`"我叫张三"` → `applicant_name: "张三"`
- 护照号提取：`"护照号G12345678"` → `passport_number: "G12345678"`
- 日期提取：`"1990年5月15日出生"` → `birth_date: "1990-05-15"`

### 3. 连接状态管理

组件显示实时的WebSocket连接状态：

- 🟢 **已连接** - 正常通信状态
- 🟡 **连接中** - 正在建立连接
- 🔴 **未连接** - 连接断开，需要重连

### 4. 消息状态跟踪

每条消息都有清晰的状态指示：

- **发送中** - 消息正在发送到服务器
- **已发送** - 消息成功发送
- **发送失败** - 消息发送失败，可以重试

## 可访问性特性

### 键盘导航
- `Tab` - 在输入框和发送按钮之间切换
- `Enter` - 发送消息
- `Shift + Enter` - 换行（多行输入）

### 屏幕阅读器支持
- 正确的ARIA标签和角色
- 实时消息公告
- 状态变化提示
- 清晰的表单字段标识

### 视觉辅助
- 高对比度模式支持
- 大字体模式兼容
- 色彩无关的状态指示
- 明确的焦点指示器

## 错误处理

### 网络错误
- 自动重连机制
- 连接状态实时显示
- 离线消息队列（后续版本）

### 输入验证
- 空消息拒绝发送
- 最大长度限制
- 特殊字符处理

### AI服务错误
- 服务不可用提示
- 超时处理
- 降级服务支持

## 测试

### 单元测试
```bash
npm run test src/tests/components/AIChatInterface.test.tsx
```

### E2E测试
```bash
npx cypress run --spec "cypress/e2e/ai-chat-interface.cy.ts"
```

### 可访问性测试
使用自动化工具和手动测试验证可访问性合规性。

## 性能优化

- 消息虚拟化（大量历史消息）
- 智能重连策略
- 消息去重和缓存
- 渐进式加载

## 后续计划

- [ ] 语音输入支持
- [ ] 文档OCR集成
- [ ] 多语言界面
- [ ] 离线模式支持
- [ ] 消息搜索功能
- [ ] 对话导出功能

## 技术栈

- **React 18** - 组件框架
- **TypeScript** - 类型安全
- **Ant Design** - UI组件库
- **Socket.io** - 实时通信
- **Vitest** - 单元测试
- **Cypress** - E2E测试

## 浏览器兼容性

- Chrome 88+
- Firefox 85+
- Safari 14+
- Edge 88+
- 移动端浏览器支持

## 许可证

本组件是移民服务系统的一部分，遵循项目整体许可证。