/**
 * AIChatInterface E2E测试
 * AI Chat Interface End-to-End Tests
 * 
 * 测试场景：
 * - 对话流程完整性测试
 * - 实时消息交互测试
 * - 表单数据更新集成测试
 * - 错误处理和恢复测试
 * - 可访问性完整性测试
 */

describe('AI Chat Interface E2E Tests', () => {
  const testConversationId = 'e2e-test-conversation';
  const testFormType = 'study_permit';

  beforeEach(() => {
    // 设置测试环境
    cy.visit('/test/ai-chat');
    
    // 等待WebSocket连接建立
    cy.get('[data-testid="connection-status"]', { timeout: 10000 })
      .should('contain', '已连接');
  });

  describe('基本对话流程测试', () => {
    it('应该完成完整的对话流程', () => {
      // 1. 验证初始状态
      cy.get('[data-testid="ai-chat-interface"]').should('be.visible');
      cy.get('[data-testid="initial-message"]')
        .should('contain', '您好！我是AI助手，可以帮助您填写表格');
      
      // 2. 发送第一条消息
      const firstMessage = '你好，我需要申请学习许可';
      cy.get('[data-testid="message-input"]')
        .type(firstMessage)
        .should('have.value', firstMessage);
      
      cy.get('[data-testid="send-button"]').click();
      
      // 3. 验证用户消息显示
      cy.get('[data-testid="user-message"]')
        .last()
        .should('contain', firstMessage);
      
      // 4. 等待AI响应
      cy.get('[data-testid="ai-message"]', { timeout: 15000 })
        .last()
        .should('be.visible')
        .and('contain.text', '学习许可');
      
      // 5. 继续对话
      const secondMessage = '我是中国学生，想去加拿大读硕士';
      cy.get('[data-testid="message-input"]')
        .type(secondMessage);
      
      cy.get('[data-testid="send-button"]').click();
      
      // 6. 验证对话历史保持
      cy.get('[data-testid="user-message"]').should('have.length', 2);
      cy.get('[data-testid="ai-message"]').should('have.length.at.least', 2);
    });

    it('应该支持Enter键发送消息', () => {
      const message = '使用Enter键发送的消息';
      
      cy.get('[data-testid="message-input"]')
        .type(message)
        .type('{enter}');
      
      cy.get('[data-testid="user-message"]')
        .last()
        .should('contain', message);
      
      // 验证输入框被清空
      cy.get('[data-testid="message-input"]').should('have.value', '');
    });

    it('应该支持多行文本输入', () => {
      const multilineMessage = '第一行内容{shift+enter}第二行内容{shift+enter}第三行内容';
      
      cy.get('[data-testid="message-input"]')
        .type(multilineMessage);
      
      // 验证文本包含换行符（通过检查textarea的值）
      cy.get('[data-testid="message-input"]')
        .should(($textarea) => {
          const value = $textarea.val() as string;
          expect(value.split('\n')).to.have.length(3);
        });
    });
  });

  describe('表单更新集成测试', () => {
    it('应该处理AI提取的表单数据更新', () => {
      // 发送包含个人信息的消息
      const personalInfo = '我叫张三，护照号是G12345678，出生日期是1990年5月15日';
      
      cy.get('[data-testid="message-input"]')
        .type(personalInfo);
      
      cy.get('[data-testid="send-button"]').click();
      
      // 等待AI处理并返回表单更新
      cy.get('[data-testid="form-update-notification"]', { timeout: 10000 })
        .should('be.visible')
        .and('contain', '已更新表单字段');
      
      // 验证表单字段被更新
      cy.get('[data-testid="form-field-applicant_name"]')
        .should('have.value', '张三');
      
      cy.get('[data-testid="form-field-passport_number"]')
        .should('have.value', 'G12345678');
      
      cy.get('[data-testid="form-field-birth_date"]')
        .should('have.value', '1990-05-15');
    });

    it('应该显示置信度指标', () => {
      const ambiguousInfo = '我的名字可能是李四或者李思';
      
      cy.get('[data-testid="message-input"]')
        .type(ambiguousInfo);
      
      cy.get('[data-testid="send-button"]').click();
      
      // 等待AI响应
      cy.get('[data-testid="ai-message"]', { timeout: 10000 })
        .last()
        .should('be.visible');
      
      // 检查置信度指标
      cy.get('[data-testid="confidence-indicator"]')
        .should('be.visible')
        .and('contain', '置信度:');
    });

    it('应该处理表单验证错误', () => {
      const invalidInfo = '我的护照号是123（无效格式）';
      
      cy.get('[data-testid="message-input"]')
        .type(invalidInfo);
      
      cy.get('[data-testid="send-button"]').click();
      
      // 等待AI处理并返回验证错误
      cy.get('[data-testid="validation-error"]', { timeout: 10000 })
        .should('be.visible')
        .and('contain', '护照号码格式无效');
    });
  });

  describe('实时性和连接测试', () => {
    it('应该处理WebSocket连接中断和重连', () => {
      // 模拟连接中断
      cy.window().then((win) => {
        // 触发离线事件
        win.dispatchEvent(new Event('offline'));
      });
      
      cy.get('[data-testid="connection-status"]')
        .should('contain', '连接中断');
      
      // 模拟网络恢复
      cy.window().then((win) => {
        win.dispatchEvent(new Event('online'));
      });
      
      cy.get('[data-testid="connection-status"]', { timeout: 10000 })
        .should('contain', '已连接');
    });

    it('应该显示消息发送状态', () => {
      // 发送消息并检查状态变化
      cy.get('[data-testid="message-input"]')
        .type('测试消息状态');
      
      cy.get('[data-testid="send-button"]').click();
      
      // 检查发送中状态
      cy.get('[data-testid="message-status"]')
        .last()
        .should('contain', '发送中');
      
      // 等待变为已发送状态
      cy.get('[data-testid="message-status"]', { timeout: 5000 })
        .last()
        .should('contain', '已发送');
    });

    it('应该处理消息发送失败', () => {
      // 先断开连接
      cy.window().then((win) => {
        win.dispatchEvent(new Event('offline'));
      });
      
      // 尝试发送消息
      cy.get('[data-testid="message-input"]')
        .type('这条消息应该发送失败');
      
      cy.get('[data-testid="send-button"]').click();
      
      // 检查失败状态
      cy.get('[data-testid="message-status"]')
        .last()
        .should('contain', '发送失败');
    });
  });

  describe('可访问性完整性测试', () => {
    it('应该支持完整的键盘导航', () => {
      // 使用Tab键导航
      cy.get('body').tab();
      cy.focused().should('match', '[data-testid="message-input"]');
      
      cy.focused().tab();
      cy.focused().should('match', '[data-testid="send-button"]');
      
      // 使用键盘操作
      cy.get('[data-testid="message-input"]')
        .focus()
        .type('键盘导航测试消息')
        .type('{enter}');
      
      cy.get('[data-testid="user-message"]')
        .last()
        .should('contain', '键盘导航测试消息');
    });

    it('应该提供正确的ARIA标签和角色', () => {
      // 检查主要元素的ARIA属性
      cy.get('[data-testid="ai-chat-interface"]')
        .should('have.attr', 'role', 'region')
        .and('have.attr', 'aria-label', 'AI智能对话界面');
      
      cy.get('[data-testid="message-list"]')
        .should('have.attr', 'role', 'log')
        .and('have.attr', 'aria-label', '对话消息列表');
      
      cy.get('[data-testid="message-input"]')
        .should('have.attr', 'aria-label', '输入消息')
        .and('have.attr', 'aria-describedby');
      
      cy.get('[data-testid="send-button"]')
        .should('have.attr', 'aria-label', '发送消息');
    });

    it('应该支持屏幕阅读器公告', () => {
      // 发送消息
      cy.get('[data-testid="message-input"]')
        .type('测试屏幕阅读器公告');
      
      cy.get('[data-testid="send-button"]').click();
      
      // 检查是否有aria-live区域用于公告
      cy.get('[data-testid="screen-reader-announcements"]')
        .should('have.attr', 'aria-live', 'polite');
      
      // 等待AI响应后检查公告
      cy.get('[data-testid="ai-message"]', { timeout: 10000 })
        .last()
        .should('be.visible');
      
      cy.get('[data-testid="screen-reader-announcements"]')
        .should('contain', '收到AI回复');
    });

    it('应该提供高对比度支持', () => {
      // 启用高对比度模式（模拟系统设置）
      cy.get('body').invoke('addClass', 'high-contrast-mode');
      
      // 检查关键元素的对比度
      cy.get('[data-testid="user-message"]')
        .should('have.css', 'background-color')
        .and('not.equal', 'rgba(0, 0, 0, 0)');
      
      cy.get('[data-testid="ai-message"]')
        .should('have.css', 'background-color')
        .and('not.equal', 'rgba(0, 0, 0, 0)');
    });
  });

  describe('错误处理和恢复测试', () => {
    it('应该处理AI服务错误', () => {
      // 模拟AI服务返回错误
      cy.intercept('POST', '/api/ai/chat', {
        statusCode: 500,
        body: { error: 'AI服务暂时不可用' }
      }).as('aiServiceError');
      
      cy.get('[data-testid="message-input"]')
        .type('这应该触发错误');
      
      cy.get('[data-testid="send-button"]').click();
      
      cy.wait('@aiServiceError');
      
      // 检查错误消息显示
      cy.get('[data-testid="error-message"]')
        .should('be.visible')
        .and('contain', 'AI服务暂时不可用');
      
      // 检查重试按钮
      cy.get('[data-testid="retry-button"]')
        .should('be.visible')
        .and('be.enabled');
    });

    it('应该支持错误恢复', () => {
      // 触发错误后恢复
      cy.intercept('POST', '/api/ai/chat', { statusCode: 500 }).as('errorResponse');
      
      cy.get('[data-testid="message-input"]')
        .type('错误消息');
      
      cy.get('[data-testid="send-button"]').click();
      
      cy.wait('@errorResponse');
      
      // 恢复正常响应
      cy.intercept('POST', '/api/ai/chat', {
        statusCode: 200,
        body: {
          messageId: 'recovery-123',
          content: '服务已恢复正常',
          confidence: 1.0
        }
      }).as('recoveryResponse');
      
      // 点击重试
      cy.get('[data-testid="retry-button"]').click();
      
      cy.wait('@recoveryResponse');
      
      // 验证恢复后正常工作
      cy.get('[data-testid="ai-message"]')
        .last()
        .should('contain', '服务已恢复正常');
    });

    it('应该处理长时间无响应', () => {
      // 模拟超时
      cy.intercept('POST', '/api/ai/chat', (req) => {
        req.reply({ delay: 31000, statusCode: 408 });
      }).as('timeoutResponse');
      
      cy.get('[data-testid="message-input"]')
        .type('超时测试消息');
      
      cy.get('[data-testid="send-button"]').click();
      
      // 检查加载状态
      cy.get('[data-testid="loading-indicator"]')
        .should('be.visible');
      
      // 等待超时
      cy.get('[data-testid="timeout-message"]', { timeout: 35000 })
        .should('be.visible')
        .and('contain', '响应超时');
    });
  });

  describe('性能和负载测试', () => {
    it('应该处理大量消息历史', () => {
      // 模拟发送多条消息
      for (let i = 1; i <= 50; i++) {
        cy.get('[data-testid="message-input"]')
          .type(`消息 ${i}`)
          .type('{enter}');
        
        // 等待消息显示
        cy.get('[data-testid="user-message"]')
          .should('have.length', i);
      }
      
      // 验证滚动到底部功能
      cy.get('[data-testid="message-list"]')
        .should('be.visible')
        .scrollTo('bottom');
      
      // 验证最新消息可见
      cy.get('[data-testid="user-message"]')
        .last()
        .should('be.visible');
    });

    it('应该优化长消息的显示', () => {
      const longMessage = 'A'.repeat(1000) + ' 这是一条很长的消息用于测试显示性能';
      
      cy.get('[data-testid="message-input"]')
        .type(longMessage);
      
      cy.get('[data-testid="send-button"]').click();
      
      // 验证长消息正确显示
      cy.get('[data-testid="user-message"]')
        .last()
        .should('contain', longMessage.substring(0, 50))
        .and('be.visible');
    });
  });
});

// 添加自定义命令支持Tab导航测试
Cypress.Commands.add('tab', { prevSubject: 'optional' }, (subject) => {
  return cy.wrap(subject).trigger('keydown', { keyCode: 9 });
});