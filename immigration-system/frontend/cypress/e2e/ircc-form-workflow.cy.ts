/**
 * IRCC Form Workflow E2E Tests
 * 测试IRCC表单从生成到最终确定的完整工作流程
 * 包含协作注释和关键用户路径100%覆盖
 */

describe('IRCC Form Workflow E2E Tests', () => {
  let testCaseId: string;
  let testFormId: string;
  let consultantAuthToken: string;
  let processorAuthToken: string;

  before(() => {
    // 设置测试数据和环境
    cy.task('seedTestData');
  });

  beforeEach(() => {
    // 清理测试数据确保每个测试的独立性
    cy.cleanupTestData();
    
    // 登录顾问用户
    cy.login('consultant@example.com', 'password123');
    
    // 获取认证token用于API调用
    cy.window().then((win) => {
      consultantAuthToken = win.localStorage.getItem('authToken') || '';
    });
  });

  afterEach(() => {
    // 测试完成后清理
    cy.cleanupTestData();
  });

  describe('完整表单生成到最终确定流程', () => {
    it('should complete full form generation to finalization process', () => {
      // === 第一阶段：创建案件和生成表单 ===
      
      // 1. 创建新案件
      cy.visit('/cases/new');
      
      // 填写案件基本信息
      cy.get('[data-cy=customer-select]').click();
      cy.contains('选择客户').click();
      cy.get('[data-cy=customer-search]').type('John Smith');
      cy.get('[data-cy=customer-option]').first().click();
      
      cy.get('[data-cy=case-type-select]').click();
      cy.contains('工作许可').click();
      
      cy.get('[data-cy=consultant-select]').click();
      cy.contains('当前用户').click();
      
      cy.get('[data-cy=priority-select]').click();
      cy.contains('高优先级').click();
      
      cy.get('[data-cy=notes-textarea]').type('IRCC IMM1294工作许可申请E2E测试案例');
      
      // 提交案件创建
      cy.get('[data-cy=submit-case-button]').click();
      cy.verifyNotification('success', '案件创建成功');
      
      // 获取创建的案件ID
      cy.url().should('include', '/cases/');
      cy.url().then((url) => {
        testCaseId = url.split('/cases/')[1].split('?')[0];
      });

      // 2. 生成IRCC表单
      cy.get('[data-cy=generate-form-button]').click();
      cy.get('[data-cy=form-template-select]').click();
      cy.contains('IMM1294 - Work Permit Application').click();
      
      cy.get('[data-cy=form-name-input]').type('John Smith工作许可申请表');
      cy.get('[data-cy=due-date-picker]').click();
      // 设置3周后到期
      cy.get('.ant-picker-today-btn').click();
      cy.get('[data-cy=generate-form-confirm]').click();
      
      // 验证表单生成成功
      cy.verifyNotification('success', '表单生成成功');
      cy.contains('IMM1294').should('be.visible');
      cy.get('[data-cy=form-completion-progress]').should('be.visible');

      // === 第二阶段：填写表单数据 ===

      // 进入表单编辑器
      cy.get('[data-cy=edit-form-button]').click();
      cy.url().should('include', '/forms/');
      
      // 获取表单ID
      cy.url().then((url) => {
        testFormId = url.split('/forms/')[1].split('/')[0];
      });

      // 填写个人信息部分
      cy.contains('Personal Information').should('be.visible');
      
      cy.get('[data-cy=field-family_name]').type('Smith');
      cy.get('[data-cy=field-given_name]').type('John Michael');
      cy.get('[data-cy=field-other_names]').type('Johnny');
      
      // 生日选择
      cy.get('[data-cy=field-date_of_birth]').click();
      cy.get('.ant-picker-year-btn').click();
      cy.contains('1990').click();
      cy.get('.ant-picker-month-btn').click();
      cy.contains('3月').click();
      cy.get('.ant-picker-cell-inner').contains('15').click();
      
      cy.get('[data-cy=field-country_of_birth]').type('United States');
      cy.get('[data-cy=field-city_of_birth]').type('New York');
      
      cy.get('[data-cy=field-sex]').click();
      cy.contains('Male').click();
      
      cy.get('[data-cy=field-marital_status]').click();
      cy.contains('Single').click();

      // 填写证件信息部分
      cy.contains('Travel Document Information').should('be.visible');
      
      cy.get('[data-cy=field-passport_number]').type('A12345678');
      cy.get('[data-cy=field-passport_country]').type('United States');
      
      // 护照到期日期
      cy.get('[data-cy=field-passport_expiry]').click();
      cy.get('.ant-picker-year-btn').click();
      cy.contains('2030').click();
      cy.get('.ant-picker-month-btn').click();
      cy.contains('12月').click();
      cy.get('.ant-picker-cell-inner').contains('31').click();
      
      cy.get('[data-cy=field-nationality]').type('American');

      // 填写联系信息部分
      cy.contains('Contact Information').should('be.visible');
      
      cy.get('[data-cy=field-current_country_of_residence]').type('United States');
      cy.get('[data-cy=field-current_address_abroad]').type('123 Main Street, New York, NY 10001, United States');
      cy.get('[data-cy=field-phone_number]').type('+1-555-123-4567');
      cy.get('[data-cy=field-email]').type('john.smith@email.com');

      // 填写工作信息部分
      cy.contains('Work Information').should('be.visible');
      
      cy.get('[data-cy=field-intended_work_location]').type('Toronto, Ontario, Canada');
      cy.get('[data-cy=field-job_title]').type('Software Engineer');
      cy.get('[data-cy=field-employer_name]').type('Tech Company Canada Inc.');
      cy.get('[data-cy=field-noc_code]').type('21232');
      
      cy.get('[data-cy=field-intended_duration]').click();
      cy.contains('2 to 3 years').click();

      // 保存草稿
      cy.get('[data-cy=save-draft-button]').click();
      cy.verifyNotification('success', '草稿保存成功');

      // === 第三阶段：表单验证 ===

      // 执行表单验证
      cy.get('[data-cy=validate-form-button]').click();
      cy.get('[data-cy=validation-loading]').should('be.visible');
      
      // 等待验证完成
      cy.get('[data-cy=validation-result]', { timeout: 15000 }).should('be.visible');
      
      // 验证结果应该显示100%完成度
      cy.get('[data-cy=completion-percentage]').should('contain', '100%');
      cy.get('[data-cy=validation-status]').should('contain', '验证通过');
      
      // 检查没有验证错误
      cy.get('[data-cy=validation-errors]').should('not.exist');

      // === 第四阶段：表单最终确定 ===

      // 最终确定表单
      cy.get('[data-cy=finalize-form-button]').click();
      
      // 确认最终确定对话框
      cy.get('[data-cy=finalize-confirmation-modal]').should('be.visible');
      cy.contains('确认最终确定表单').should('be.visible');
      cy.contains('最终确定后表单将无法修改').should('be.visible');
      
      cy.get('[data-cy=confirm-finalize-button]').click();
      
      // 验证最终确定成功
      cy.verifyNotification('success', '表单最终确定成功');
      cy.get('[data-cy=form-status]').should('contain', '已最终确定');
      cy.get('[data-cy=finalized-timestamp]').should('be.visible');
      
      // 验证表单被锁定
      cy.get('[data-cy=form-locked-indicator]').should('be.visible');
      cy.get('[data-cy=edit-form-button]').should('be.disabled');

      // === 第五阶段：PDF生成和验证 ===

      // 生成官方PDF
      cy.get('[data-cy=generate-pdf-button]').click();
      
      // 选择PDF选项
      cy.get('[data-cy=pdf-format-select]').click();
      cy.contains('A4').click();
      
      cy.get('[data-cy=include-watermark-switch]').click();
      cy.get('[data-cy=watermark-text-input]').type('OFFICIAL SUBMISSION');
      
      cy.get('[data-cy=generate-pdf-confirm]').click();
      
      // 验证PDF生成成功（文件下载）
      cy.get('[data-cy=pdf-generation-status]').should('contain', '生成成功');
      cy.get('[data-cy=download-pdf-link]').should('be.visible');

      // 验证完整工作流统计
      cy.get('[data-cy=workflow-completion-summary]').within(() => {
        cy.contains('表单生成').should('be.visible');
        cy.contains('数据填写完成').should('be.visible');
        cy.contains('验证通过').should('be.visible');
        cy.contains('最终确定').should('be.visible');
        cy.contains('PDF生成').should('be.visible');
      });
    });

    it('should handle form validation errors and corrections', () => {
      // 创建测试案件
      cy.createTestCase({
        customer_id: 'test-customer-001',
        case_type: 'work_permit',
        consultant_id: 'test-consultant-001',
        priority: 'normal',
        notes: 'Validation error test case'
      }).then((caseResponse) => {
        testCaseId = caseResponse.id;

        // 访问案件详情页
        cy.visit(`/cases/${testCaseId}`);
        
        // 生成表单
        cy.get('[data-cy=generate-form-button]').click();
        cy.get('[data-cy=form-template-select]').click();
        cy.contains('IMM1294').click();
        cy.get('[data-cy=form-name-input]').type('验证错误测试表单');
        cy.get('[data-cy=generate-form-confirm]').click();
        
        // 进入表单编辑
        cy.get('[data-cy=edit-form-button]').click();
        
        // 故意填写错误数据
        cy.get('[data-cy=field-family_name]').type('Smith');
        cy.get('[data-cy=field-given_name]').type('J'); // 太短
        cy.get('[data-cy=field-passport_number]').type('INVALID'); // 错误格式
        cy.get('[data-cy=field-email]').type('invalid-email'); // 错误邮箱格式
        cy.get('[data-cy=field-noc_code]').type('12'); // NOC代码太短
        
        // 尝试验证表单
        cy.get('[data-cy=validate-form-button]').click();
        
        // 验证应该失败
        cy.get('[data-cy=validation-result]').should('be.visible');
        cy.get('[data-cy=validation-status]').should('contain', '验证失败');
        
        // 检查具体错误信息
        cy.get('[data-cy=validation-errors]').should('be.visible');
        cy.get('[data-cy=validation-error]').should('contain', 'passport_number');
        cy.get('[data-cy=validation-error]').should('contain', 'email');
        cy.get('[data-cy=validation-error]').should('contain', 'noc_code');
        
        // 修正错误
        cy.get('[data-cy=field-given_name]').clear().type('John Michael');
        cy.get('[data-cy=field-passport_number]').clear().type('A12345678');
        cy.get('[data-cy=field-email]').clear().type('john.smith@email.com');
        cy.get('[data-cy=field-noc_code]').clear().type('21232');
        
        // 重新验证
        cy.get('[data-cy=validate-form-button]').click();
        cy.get('[data-cy=validation-status]').should('contain', '验证通过');
        cy.get('[data-cy=completion-percentage]').should('contain', '100%');
        
        // 验证可以最终确定
        cy.get('[data-cy=finalize-form-button]').should('not.be.disabled');
      });
    });
  });

  describe('协作注释工作流测试', () => {
    beforeEach(() => {
      // 设置多用户环境
      cy.login('processor@example.com', 'password123');
      cy.window().then((win) => {
        processorAuthToken = win.localStorage.getItem('authToken') || '';
      });
    });

    it('should handle collaborative annotation workflow', () => {
      // === 准备阶段：创建表单 ===
      
      // 顾问创建案件和表单
      cy.login('consultant@example.com', 'password123');
      
      cy.createTestCase({
        customer_id: 'test-customer-002',
        case_type: 'work_permit',
        consultant_id: 'test-consultant-001',
        priority: 'high',
        notes: 'Collaborative annotation test case'
      }).then((caseResponse) => {
        testCaseId = caseResponse.id;

        // 生成表单
        cy.request({
          method: 'POST',
          url: '/api/v1/forms/generate',
          headers: { 'Authorization': `Bearer ${consultantAuthToken}` },
          body: {
            case_id: testCaseId,
            form_name: '协作注释测试表单',
            form_type: 'IMM1294',
            priority: 'high',
            assigned_to: 'test-processor-001'
          }
        }).then((formResponse) => {
          testFormId = formResponse.body.data.form_id;

          // === 第一阶段：顾问填写部分数据 ===
          
          cy.visit(`/forms/${testFormId}/edit`);
          
          // 填写基本信息
          cy.get('[data-cy=field-family_name]').type('Johnson');
          cy.get('[data-cy=field-given_name]').type('Alice');
          cy.get('[data-cy=field-email]').type('alice.johnson@email.com');
          
          // 顾问添加注释到护照号码字段
          cy.get('[data-cy=field-passport_number]').rightclick();
          cy.get('[data-cy=add-annotation-menu]').click();
          
          cy.get('[data-cy=annotation-modal]').should('be.visible');
          cy.get('[data-cy=annotation-type-select]').click();
          cy.contains('建议').click();
          
          cy.get('[data-cy=annotation-content-textarea]').type('请客户提供最新护照信息，确保护照在申请期间有效期至少6个月');
          cy.get('[data-cy=annotation-highlight-switch]').click();
          cy.get('[data-cy=save-annotation-button]').click();
          
          // 验证注释添加成功
          cy.get('[data-cy=field-passport_number-annotations]').should('be.visible');
          cy.get('[data-cy=annotation-count-badge]').should('contain', '1');
          
          // 保存草稿
          cy.get('[data-cy=save-draft-button]').click();
          cy.verifyNotification('success', '草稿保存成功');
          
          // === 第二阶段：处理员接管并添加注释 ===
          
          // 切换到处理员账户
          cy.login('processor@example.com', 'password123');
          
          // 处理员访问表单
          cy.visit(`/forms/${testFormId}/edit`);
          
          // 验证可以看到顾问的注释
          cy.get('[data-cy=field-passport_number-annotations]').should('be.visible');
          cy.contains('请客户提供最新护照信息').should('be.visible');
          
          // 继续填写表单
          cy.get('[data-cy=field-passport_number]').type('B98765432');
          cy.get('[data-cy=field-passport_country]').type('United States');
          
          // 处理员在工作信息字段添加注释
          cy.get('[data-cy=field-job_title]').rightclick();
          cy.get('[data-cy=add-annotation-menu]').click();
          
          cy.get('[data-cy=annotation-type-select]').click();
          cy.contains('警告').click();
          
          cy.get('[data-cy=annotation-content-textarea]').type('需要验证职位是否与LMIA批准的职位一致');
          cy.get('[data-cy=save-annotation-button]').click();
          
          // 填写工作信息
          cy.get('[data-cy=field-job_title]').type('Software Developer');
          cy.get('[data-cy=field-employer_name]').type('Canadian Tech Solutions Inc.');
          cy.get('[data-cy=field-noc_code]').type('21232');
          
          // === 第三阶段：协作验证和解决注释 ===
          
          // 处理员回复顾问的注释
          cy.get('[data-cy=field-passport_number-annotations]').within(() => {
            cy.get('[data-cy=reply-annotation-button]').click();
          });
          
          cy.get('[data-cy=annotation-reply-modal]').should('be.visible');
          cy.get('[data-cy=reply-content-textarea]').type('已确认护照信息，有效期到2030年12月');
          cy.get('[data-cy=reply-type-select]').click();
          cy.contains('解决').click();
          cy.get('[data-cy=save-reply-button]').click();
          
          // 验证回复添加成功
          cy.get('[data-cy=annotation-count-badge]').should('contain', '2');
          cy.contains('已确认护照信息').should('be.visible');
          
          // 处理员标记注释为已解决
          cy.get('[data-cy=annotation-resolve-button]').click();
          cy.get('[data-cy=annotation-status]').should('contain', '已解决');
          
          // === 第四阶段：最终审核和提交 ===
          
          // 完成剩余必填字段
          cy.get('[data-cy=field-intended_duration]').click();
          cy.contains('2 to 3 years').click();
          
          // 验证表单完整性
          cy.get('[data-cy=validate-form-button]').click();
          cy.get('[data-cy=validation-status]').should('contain', '验证通过');
          cy.get('[data-cy=completion-percentage]').should('contain', '100%');
          
          // 检查所有注释状态
          cy.get('[data-cy=annotation-summary]').within(() => {
            cy.contains('总计注释: 2').should('be.visible');
            cy.contains('已解决: 1').should('be.visible');
            cy.contains('待处理: 1').should('be.visible');
          });
          
          // 协作完成后最终确定
          cy.get('[data-cy=finalize-form-button]').click();
          cy.get('[data-cy=confirm-finalize-button]').click();
          
          // 验证最终确定成功
          cy.verifyNotification('success', '表单最终确定成功');
          cy.get('[data-cy=form-status]').should('contain', '已最终确定');
          
          // 验证协作历史记录
          cy.get('[data-cy=collaboration-history-tab]').click();
          cy.get('[data-cy=collaboration-event]').should('have.length.greaterThan', 4);
          cy.contains('顾问添加注释').should('be.visible');
          cy.contains('处理员回复注释').should('be.visible');
          cy.contains('注释标记为已解决').should('be.visible');
        });
      });
    });

    it('should support real-time collaboration with websocket updates', () => {
      // 创建测试表单
      cy.createTestCase({
        customer_id: 'test-customer-003',
        case_type: 'work_permit',
        consultant_id: 'test-consultant-001',
        priority: 'normal'
      }).then((caseResponse) => {
        
        cy.request({
          method: 'POST',
          url: '/api/v1/forms/generate',
          headers: { 'Authorization': `Bearer ${consultantAuthToken}` },
          body: {
            case_id: caseResponse.id,
            form_name: '实时协作测试表单',
            form_type: 'IMM1294'
          }
        }).then((formResponse) => {
          testFormId = formResponse.body.data.form_id;
          
          // 顾问打开表单编辑器
          cy.visit(`/forms/${testFormId}/edit`);
          
          // 验证WebSocket连接状态
          cy.get('[data-cy=websocket-status]').should('contain', '已连接');
          
          // 模拟另一个用户的操作（通过API）
          cy.request({
            method: 'POST',
            url: `/api/v1/forms/${testFormId}/draft/save`,
            headers: { 'Authorization': `Bearer ${processorAuthToken}` },
            body: {
              form_data: {
                family_name: 'Williams',
                given_name: 'Sarah'
              }
            }
          });
          
          // 验证实时更新
          cy.get('[data-cy=realtime-update-notification]', { timeout: 5000 })
            .should('be.visible')
            .should('contain', '其他用户正在编辑此表单');
          
          // 验证字段值实时更新
          cy.get('[data-cy=field-family_name]').should('have.value', 'Williams');
          cy.get('[data-cy=field-given_name]').should('have.value', 'Sarah');
          
          // 验证协作用户指示器
          cy.get('[data-cy=active-collaborators]').should('be.visible');
          cy.get('[data-cy=collaborator-avatar]').should('have.length', 2); // 当前用户 + 其他用户
        });
      });
    });
  });

  describe('表单提交流程验证', () => {
    it('should validate form submission process', () => {
      // === 准备阶段：创建完整表单 ===
      
      cy.createTestCase({
        customer_id: 'test-customer-004',
        case_type: 'work_permit',
        consultant_id: 'test-consultant-001',
        priority: 'urgent'
      }).then((caseResponse) => {
        testCaseId = caseResponse.id;

        cy.request({
          method: 'POST',
          url: '/api/v1/forms/generate',
          headers: { 'Authorization': `Bearer ${consultantAuthToken}` },
          body: {
            case_id: testCaseId,
            form_name: '提交流程测试表单',
            form_type: 'IMM1294',
            priority: 'urgent'
          }
        }).then((formResponse) => {
          testFormId = formResponse.body.data.form_id;
          
          // === 第一阶段：填写完整表单数据 ===
          
          cy.visit(`/forms/${testFormId}/edit`);
          
          // 使用动态Mock数据填写表单
          cy.request('GET', '/api/v1/mock/form-data/IMM1294').then((mockDataResponse) => {
            const mockData = mockDataResponse.body.data;
            
            // 填写所有必填字段
            Object.keys(mockData).forEach(fieldName => {
              if (mockData[fieldName] !== null && mockData[fieldName] !== '') {
                cy.get(`[data-cy=field-${fieldName}]`).then($field => {
                  if ($field.is('input[type="text"], input[type="email"], textarea')) {
                    cy.get(`[data-cy=field-${fieldName}]`).clear().type(mockData[fieldName]);
                  } else if ($field.is('.ant-select-selector')) {
                    cy.get(`[data-cy=field-${fieldName}]`).click();
                    cy.contains(mockData[fieldName]).click();
                  } else if ($field.is('.ant-picker-input')) {
                    cy.get(`[data-cy=field-${fieldName}]`).click();
                    // 处理日期选择逻辑
                    const date = dayjs(mockData[fieldName]);
                    cy.get(`.ant-picker-cell-inner`).contains(date.date().toString()).click();
                  }
                });
              }
            });
          });
          
          // === 第二阶段：逐步验证提交流程 ===
          
          // 1. 草稿保存验证
          cy.get('[data-cy=save-draft-button]').click();
          cy.verifyNotification('success', '草稿保存成功');
          cy.get('[data-cy=last-saved-time]').should('be.visible');
          
          // 2. 表单验证
          cy.get('[data-cy=validate-form-button]').click();
          cy.get('[data-cy=validation-status]').should('contain', '验证通过');
          
          // 验证所有必填字段完成
          cy.get('[data-cy=required-fields-status]').within(() => {
            cy.get('[data-cy=completed-required-fields]').should('be.visible');
            cy.get('[data-cy=missing-required-fields]').should('not.exist');
          });
          
          // 3. 预提交检查
          cy.get('[data-cy=pre-submit-check-button]').click();
          
          cy.get('[data-cy=pre-submit-checklist]').within(() => {
            cy.get('[data-cy=check-data-completeness]').should('contain', '✓ 数据完整性');
            cy.get('[data-cy=check-validation-passed]').should('contain', '✓ 验证通过');
            cy.get('[data-cy=check-required-documents]').should('contain', '✓ 必需文档');
            cy.get('[data-cy=check-collaborator-approvals]').should('contain', '✓ 协作确认');
          });
          
          // 4. 最终确定流程
          cy.get('[data-cy=finalize-form-button]').click();
          
          // 确认对话框验证
          cy.get('[data-cy=finalize-confirmation-modal]').within(() => {
            cy.contains('表单提交确认').should('be.visible');
            cy.contains('确认所有信息无误').should('be.visible');
            cy.contains('提交后无法修改').should('be.visible');
            
            // 检查提交前摘要
            cy.get('[data-cy=submission-summary]').within(() => {
              cy.contains('表单类型: IMM1294').should('be.visible');
              cy.contains('完成度: 100%').should('be.visible');
              cy.contains('验证状态: 通过').should('be.visible');
            });
            
            // 确认提交
            cy.get('[data-cy=final-submit-button]').click();
          });
          
          // === 第三阶段：提交后状态验证 ===
          
          // 验证最终确定成功
          cy.verifyNotification('success', '表单提交成功');
          
          // 验证表单状态更新
          cy.get('[data-cy=form-status]').should('contain', '已提交');
          cy.get('[data-cy=submitted-timestamp]').should('be.visible');
          cy.get('[data-cy=submitted-by]').should('contain', 'consultant@example.com');
          
          // 验证表单锁定
          cy.get('[data-cy=form-locked-indicator]').should('be.visible');
          cy.get('[data-cy=edit-form-button]').should('be.disabled');
          
          // 验证只读模式
          cy.get('[data-cy=field-family_name]').should('be.disabled');
          cy.get('[data-cy=field-given_name]').should('be.disabled');
          
          // === 第四阶段：提交后操作验证 ===
          
          // 生成最终PDF
          cy.get('[data-cy=generate-final-pdf-button]').click();
          cy.get('[data-cy=pdf-generation-status]').should('contain', '生成成功');
          
          // 验证提交历史记录
          cy.get('[data-cy=submission-history-tab]').click();
          cy.get('[data-cy=submission-timeline]').within(() => {
            cy.contains('表单创建').should('be.visible');
            cy.contains('数据填写').should('be.visible'); 
            cy.contains('协作注释').should('be.visible');
            cy.contains('验证通过').should('be.visible');
            cy.contains('最终提交').should('be.visible');
          });
          
          // 验证案件状态同步更新
          cy.visit(`/cases/${testCaseId}`);
          cy.get('[data-cy=case-status]').should('contain', '文档已提交');
          cy.get('[data-cy=case-progress-indicator]').should('contain', '75%');
        });
      });
    });

    it('should handle form submission with digital signatures', () => {
      // 创建需要数字签名的表单
      cy.createTestCase({
        customer_id: 'test-customer-005',
        case_type: 'work_permit'
      }).then((caseResponse) => {
        
        cy.request({
          method: 'POST',
          url: '/api/v1/forms/generate',
          headers: { 'Authorization': `Bearer ${consultantAuthToken}` },
          body: {
            case_id: caseResponse.id,
            form_name: '数字签名测试表单',
            form_type: 'IMM1294'
          }
        }).then((formResponse) => {
          testFormId = formResponse.body.data.form_id;
          
          cy.visit(`/forms/${testFormId}/edit`);
          
          // 填写完整表单（使用快速填写功能）
          cy.get('[data-cy=quick-fill-button]').click();
          cy.get('[data-cy=quick-fill-template]').click();
          cy.contains('标准工作许可申请').click();
          cy.get('[data-cy=confirm-quick-fill]').click();
          
          // 验证快速填写成功
          cy.get('[data-cy=completion-percentage]').should('contain', '100%');
          
          // 进入数字签名阶段
          cy.get('[data-cy=digital-signature-tab]').click();
          
          // 申请人签名
          cy.get('[data-cy=applicant-signature-section]').within(() => {
            cy.contains('申请人签名').should('be.visible');
            cy.get('[data-cy=signature-canvas]').should('be.visible');
            
            // 模拟手写签名
            cy.get('[data-cy=signature-canvas]').trigger('mousedown', { x: 50, y: 50 });
            cy.get('[data-cy=signature-canvas]').trigger('mousemove', { x: 100, y: 30 });
            cy.get('[data-cy=signature-canvas]').trigger('mousemove', { x: 150, y: 50 });
            cy.get('[data-cy=signature-canvas]').trigger('mouseup');
            
            cy.get('[data-cy=signature-date-picker]').click();
            cy.get('.ant-picker-today-btn').click();
            
            cy.get('[data-cy=confirm-signature-button]').click();
          });
          
          // 验证签名保存
          cy.get('[data-cy=applicant-signature-status]').should('contain', '已签名');
          
          // 代理人签名（如果需要）
          cy.get('[data-cy=representative-signature-section]').within(() => {
            cy.get('[data-cy=skip-representative-signature]').click();
          });
          
          // 最终提交带签名的表单
          cy.get('[data-cy=submit-with-signatures-button]').click();
          
          cy.get('[data-cy=signature-confirmation-modal]').within(() => {
            cy.contains('数字签名确认').should('be.visible');
            cy.contains('申请人签名: 已完成').should('be.visible');
            cy.contains('代理人签名: 已跳过').should('be.visible');
            
            cy.get('[data-cy=final-submit-with-signatures]').click();
          });
          
          // 验证带签名提交成功
          cy.verifyNotification('success', '表单已成功提交并保存数字签名');
          cy.get('[data-cy=form-status]').should('contain', '已签名提交');
          cy.get('[data-cy=signature-verification-status]').should('contain', '签名验证通过');
        });
      });
    });
  });

  describe('错误处理和边界情况', () => {
    it('should handle network errors during form operations', () => {
      cy.createTestCase({
        customer_id: 'test-customer-006',
        case_type: 'work_permit'
      }).then((caseResponse) => {
        testCaseId = caseResponse.id;
        
        // 生成表单
        cy.request({
          method: 'POST',
          url: '/api/v1/forms/generate',
          headers: { 'Authorization': `Bearer ${consultantAuthToken}` },
          body: {
            case_id: testCaseId,
            form_name: '网络错误测试表单',
            form_type: 'IMM1294'
          }
        }).then((formResponse) => {
          testFormId = formResponse.body.data.form_id;
          
          cy.visit(`/forms/${testFormId}/edit`);
          
          // 模拟网络慢速连接
          cy.simulateSlowNetwork();
          
          // 填写一些字段
          cy.get('[data-cy=field-family_name]').type('TestUser');
          cy.get('[data-cy=field-given_name]').type('Network');
          
          // 尝试保存（应该显示加载状态）
          cy.get('[data-cy=save-draft-button]').click();
          cy.get('[data-cy=saving-indicator]').should('be.visible');
          
          // 等待操作完成
          cy.get('[data-cy=saving-indicator]', { timeout: 10000 }).should('not.exist');
          cy.verifyNotification('success', '草稿保存成功');
          
          // 模拟网络错误
          cy.intercept('POST', `/api/v1/forms/${testFormId}/validate`, { statusCode: 500 }).as('validateError');
          
          cy.get('[data-cy=validate-form-button]').click();
          cy.wait('@validateError');
          
          // 验证错误处理
          cy.verifyNotification('error', '验证请求失败');
          cy.get('[data-cy=retry-validation-button]').should('be.visible');
          
          // 重试操作
          cy.intercept('POST', `/api/v1/forms/${testFormId}/validate`, { fixture: 'form-validation-success.json' }).as('validateSuccess');
          
          cy.get('[data-cy=retry-validation-button]').click();
          cy.wait('@validateSuccess');
          
          cy.verifyNotification('success', '验证完成');
        });
      });
    });

    it('should handle concurrent editing conflicts', () => {
      cy.createTestCase({
        customer_id: 'test-customer-007',
        case_type: 'work_permit'
      }).then((caseResponse) => {
        
        cy.request({
          method: 'POST',
          url: '/api/v1/forms/generate',
          headers: { 'Authorization': `Bearer ${consultantAuthToken}` },
          body: {
            case_id: caseResponse.id,
            form_name: '并发编辑测试表单',
            form_type: 'IMM1294'
          }
        }).then((formResponse) => {
          testFormId = formResponse.body.data.form_id;
          
          cy.visit(`/forms/${testFormId}/edit`);
          
          // 用户A填写字段
          cy.get('[data-cy=field-family_name]').type('ConflictTest');
          
          // 模拟用户B的并发修改
          cy.request({
            method: 'PUT',
            url: `/api/v1/forms/${testFormId}`,
            headers: { 'Authorization': `Bearer ${processorAuthToken}` },
            body: {
              form_data: {
                family_name: 'AnotherUser',
                given_name: 'Modified'
              }
            }
          });
          
          // 用户A尝试保存（应该检测到冲突）
          cy.get('[data-cy=save-draft-button]').click();
          
          // 验证冲突检测
          cy.get('[data-cy=conflict-resolution-modal]').should('be.visible');
          cy.contains('检测到并发修改').should('be.visible');
          
          // 显示冲突字段
          cy.get('[data-cy=conflict-fields]').within(() => {
            cy.contains('family_name').should('be.visible');
            cy.contains('当前值: ConflictTest').should('be.visible');
            cy.contains('服务器值: AnotherUser').should('be.visible');
          });
          
          // 选择解决方案
          cy.get('[data-cy=conflict-resolution-keep-mine]').click();
          cy.get('[data-cy=resolve-conflicts-button]').click();
          
          // 验证冲突解决
          cy.verifyNotification('success', '冲突已解决，表单已保存');
          cy.get('[data-cy=field-family_name]').should('have.value', 'ConflictTest');
        });
      });
    });
  });

  describe('性能和可访问性测试', () => {
    it('should maintain performance standards during form operations', () => {
      cy.createTestCase({
        customer_id: 'test-customer-008',
        case_type: 'work_permit'
      }).then((caseResponse) => {
        
        cy.request({
          method: 'POST',
          url: '/api/v1/forms/generate',
          headers: { 'Authorization': `Bearer ${consultantAuthToken}` },
          body: {
            case_id: caseResponse.id,
            form_name: '性能测试表单',
            form_type: 'IMM1294'
          }
        }).then((formResponse) => {
          testFormId = formResponse.body.data.form_id;
          
          // 测试页面加载性能
          const startTime = Date.now();
          cy.visit(`/forms/${testFormId}/edit`);
          
          // 验证表单加载时间 < 3秒
          cy.get('[data-cy=form-editor-loaded]').should('be.visible');
          cy.then(() => {
            const loadTime = Date.now() - startTime;
            expect(loadTime).to.be.lessThan(3000);
          });
          
          // 测试字段操作响应性能
          cy.get('[data-cy=field-family_name]').type('PerformanceTest');
          cy.get('[data-cy=field-value-updated]').should('be.visible'); // 应该立即响应
          
          // 测试大量字段快速填写性能
          const fieldValues = {
            given_name: 'Performance',
            email: 'performance@test.com',
            phone_number: '+1-555-999-0000',
            current_address_abroad: '123 Performance Test Street, Test City, Test State, 12345',
            job_title: 'Performance Test Engineer',
            employer_name: 'Performance Testing Company Ltd.'
          };
          
          Object.keys(fieldValues).forEach(fieldName => {
            cy.get(`[data-cy=field-${fieldName}]`).type(fieldValues[fieldName], { delay: 0 });
          });
          
          // 测试保存操作性能
          const saveStartTime = Date.now();
          cy.get('[data-cy=save-draft-button]').click();
          cy.get('[data-cy=save-completed]').should('be.visible');
          
          cy.then(() => {
            const saveTime = Date.now() - saveStartTime;
            expect(saveTime).to.be.lessThan(2000); // 保存应该在2秒内完成
          });
        });
      });
    });

    it('should meet accessibility standards', () => {
      cy.createTestCase({
        customer_id: 'test-customer-009',
        case_type: 'work_permit'
      }).then((caseResponse) => {
        
        cy.request({
          method: 'POST',
          url: '/api/v1/forms/generate',
          headers: { 'Authorization': `Bearer ${consultantAuthToken}` },
          body: {
            case_id: caseResponse.id,
            form_name: '无障碍访问测试表单',
            form_type: 'IMM1294'
          }
        }).then((formResponse) => {
          testFormId = formResponse.body.data.form_id;
          
          cy.visit(`/forms/${testFormId}/edit`);
          
          // 检查基本可访问性
          cy.checkA11y();
          
          // 测试键盘导航
          cy.get('[data-cy=field-family_name]').focus();
          cy.focused().should('have.attr', 'data-cy', 'field-family_name');
          
          // Tab键导航到下一个字段
          cy.get('[data-cy=field-family_name]').tab();
          cy.focused().should('have.attr', 'data-cy', 'field-given_name');
          
          // 验证aria标签
          cy.get('[data-cy=field-family_name]').should('have.attr', 'aria-label');
          cy.get('[data-cy=field-family_name]').should('have.attr', 'aria-required', 'true');
          
          // 验证错误信息可访问性
          cy.get('[data-cy=field-passport_number]').type('INVALID');
          cy.get('[data-cy=validate-form-button]').click();
          
          cy.get('[data-cy=field-passport_number]').should('have.attr', 'aria-invalid', 'true');
          cy.get('[data-cy=field-passport_number-error]').should('have.attr', 'aria-live', 'polite');
          
          // 再次检查可访问性（包含错误状态）
          cy.checkA11y('.form-preview-editor', {
            tags: ['wcag2a', 'wcag2aa'],
            rules: {
              'color-contrast': { enabled: true }
            }
          });
        });
      });
    });
  });

  describe('表单工作流状态转换', () => {
    it('should correctly handle form workflow state transitions', () => {
      cy.createTestCase({
        customer_id: 'test-customer-010',
        case_type: 'work_permit'
      }).then((caseResponse) => {
        
        cy.request({
          method: 'POST',
          url: '/api/v1/forms/generate',
          headers: { 'Authorization': `Bearer ${consultantAuthToken}` },
          body: {
            case_id: caseResponse.id,
            form_name: '工作流状态测试表单',
            form_type: 'IMM1294'
          }
        }).then((formResponse) => {
          testFormId = formResponse.body.data.form_id;
          
          // === 验证初始状态 ===
          cy.visit(`/forms/${testFormId}/edit`);
          cy.get('[data-cy=form-workflow-status]').should('contain', '草稿');
          cy.get('[data-cy=available-actions]').should('contain', '保存草稿');
          cy.get('[data-cy=available-actions]').should('contain', '验证表单');
          
          // === 状态转换：草稿 → 进行中 ===
          cy.get('[data-cy=field-family_name]').type('WorkflowTest');
          cy.get('[data-cy=save-draft-button]').click();
          
          cy.get('[data-cy=form-workflow-status]').should('contain', '进行中');
          cy.get('[data-cy=workflow-progress-indicator]').should('be.visible');
          
          // === 状态转换：进行中 → 待验证 ===
          // 填写所有必填字段
          cy.get('[data-cy=auto-fill-required]').click(); // 使用自动填写功能
          cy.get('[data-cy=completion-percentage]').should('contain', '100%');
          
          cy.get('[data-cy=form-workflow-status]').should('contain', '待验证');
          cy.get('[data-cy=available-actions]').should('contain', '验证表单');
          
          // === 状态转换：待验证 → 已验证 ===
          cy.get('[data-cy=validate-form-button]').click();
          cy.get('[data-cy=validation-status]').should('contain', '验证通过');
          
          cy.get('[data-cy=form-workflow-status]').should('contain', '已验证');
          cy.get('[data-cy=available-actions]').should('contain', '最终确定');
          
          // === 状态转换：已验证 → 已提交 ===
          cy.get('[data-cy=finalize-form-button]').click();
          cy.get('[data-cy=confirm-finalize-button]').click();
          
          cy.get('[data-cy=form-workflow-status]').should('contain', '已提交');
          cy.get('[data-cy=available-actions]').should('contain', '生成PDF');
          cy.get('[data-cy=available-actions]').should('not.contain', '编辑表单');
          
          // 验证工作流历史
          cy.get('[data-cy=workflow-history-tab]').click();
          cy.get('[data-cy=workflow-step]').should('have.length', 5);
          cy.contains('草稿创建').should('be.visible');
          cy.contains('数据填写').should('be.visible');
          cy.contains('验证完成').should('be.visible');
          cy.contains('最终提交').should('be.visible');
        });
      });
    });
  });
});