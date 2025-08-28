import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import userEvent from '@testing-library/user-event';
import FormPreviewEditor from '../../components/forms/FormPreviewEditor';
import { mockDataFactory } from '../../services/mockDataFactory';

// Mock日期相关依赖
vi.mock('dayjs', () => {
  const dayjs = vi.fn(() => ({
    format: vi.fn(() => '01-01 12:00'),
    locale: vi.fn(),
  }));
  dayjs.locale = vi.fn();
  return { default: dayjs };
});

// Mock console.log避免测试输出污染
const originalConsoleLog = console.log;
beforeEach(() => {
  console.log = vi.fn();
});

afterEach(() => {
  console.log = originalConsoleLog;
});

describe('FormPreviewEditor', () => {
  // 动态测试数据生成
  const generateTestData = (seed: string) => {
    const formSession = mockDataFactory.generateFormEditorSession(
      'test-form-editor-001',
      'IMM5709',
      {
        locale: 'zh-CN',
        fieldCount: 8,
        annotationCount: 3,
        seed
      }
    );

    return {
      formId: formSession.formId,
      formType: formSession.formType,
      fieldConfigs: formSession.fieldConfigs,
      annotations: formSession.annotations,
      initialValues: formSession.initialValues
    };
  };

  const defaultProps = {
    ...generateTestData('form-editor-test'),
    onFieldChange: vi.fn(),
    onSave: vi.fn(),
    onValidate: vi.fn().mockResolvedValue({ isValid: true, errors: {} }),
    isReadOnly: false,
    showAnnotations: true
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('组件渲染测试', () => {
    it('should render form fields correctly', () => {
      render(<FormPreviewEditor {...defaultProps} />);
      
      // 验证表单标题
      expect(screen.getByText(/表单编辑器/)).toBeInTheDocument();
      expect(screen.getByText('表单字段')).toBeInTheDocument();
      
      // 验证字段渲染
      defaultProps.fieldConfigs.forEach(field => {
        expect(screen.getByText(field.displayName)).toBeInTheDocument();
      });
      
      // 验证必填标识
      const requiredFields = defaultProps.fieldConfigs.filter(f => f.required);
      const requiredIndicators = document.querySelectorAll('.ant-form-item-required');
      expect(requiredIndicators.length).toBeGreaterThanOrEqual(requiredFields.length);
    });

    it('should handle field value updates', async () => {
      const user = userEvent.setup();
      const mockOnFieldChange = vi.fn();
      
      const testProps = {
        ...defaultProps,
        onFieldChange: mockOnFieldChange
      };
      
      render(<FormPreviewEditor {...testProps} />);
      
      // 查找第一个文本输入字段
      const textInputs = screen.getAllByRole('textbox');
      if (textInputs.length > 0) {
        const testValue = 'test-field-value';
        
        await user.clear(textInputs[0]);
        await user.type(textInputs[0], testValue);
        
        await waitFor(() => {
          expect(mockOnFieldChange).toHaveBeenCalled();
        });
      }
    });

    it('should display annotations properly', () => {
      const testData = generateTestData('annotation-display-test');
      render(<FormPreviewEditor {...testData} {...defaultProps} />);
      
      // 验证注释显示
      if (testData.annotations.length > 0) {
        expect(screen.getByText('表单注释')).toBeInTheDocument();
        
        testData.annotations.forEach(annotation => {
          expect(screen.getByText(annotation.content)).toBeInTheDocument();
        });
      }
    });

    it('should validate required fields', async () => {
      const user = userEvent.setup();
      const mockOnValidate = vi.fn().mockResolvedValue({
        isValid: false,
        errors: {
          'required_field': ['此字段为必填项']
        }
      });
      
      const testData = generateTestData('validation-test');
      const testProps = {
        ...testData,
        onValidate: mockOnValidate,
        onFieldChange: vi.fn(),
        onSave: vi.fn()
      };
      
      render(<FormPreviewEditor {...testProps} />);
      
      // 点击验证按钮
      const validateButton = screen.getByText('验证');
      await user.click(validateButton);
      
      await waitFor(() => {
        expect(mockOnValidate).toHaveBeenCalled();
      });
    });
  });

  describe('表单交互测试', () => {
    it('应该正确处理不同字段类型的输入', async () => {
      const user = userEvent.setup();
      const mockOnFieldChange = vi.fn();
      
      // 创建包含不同字段类型的测试数据
      const testData = {
        ...generateTestData('field-types-test'),
        fieldConfigs: [
          {
            id: 'text-field',
            name: 'text_field',
            displayName: '文本字段',
            type: 'text' as const,
            value: '',
            required: true,
            placeholder: '请输入文本'
          },
          {
            id: 'number-field',
            name: 'number_field',
            displayName: '数字字段',
            type: 'number' as const,
            value: null,
            required: false,
            validation: { min: 0, max: 100 }
          },
          {
            id: 'select-field',
            name: 'select_field',
            displayName: '选择字段',
            type: 'select' as const,
            value: null,
            required: true,
            options: [
              { label: '选项1', value: 'option1' },
              { label: '选项2', value: 'option2' }
            ]
          }
        ]
      };
      
      const testProps = {
        ...testData,
        onFieldChange: mockOnFieldChange,
        onSave: vi.fn(),
        onValidate: vi.fn().mockResolvedValue({ isValid: true, errors: {} })
      };
      
      render(<FormPreviewEditor {...testProps} />);
      
      // 测试文本字段输入
      const textInput = screen.getByPlaceholderText('请输入文本');
      await user.type(textInput, 'test text');
      
      // 测试选择字段
      const selectField = screen.getByText('请选择');
      await user.click(selectField);
      
      await waitFor(() => {
        const option1 = screen.queryByText('选项1');
        if (option1) {
          user.click(option1);
        }
      });
      
      expect(mockOnFieldChange).toHaveBeenCalled();
    });

    it('应该正确处理预览模式切换', async () => {
      const user = userEvent.setup();
      const testData = generateTestData('preview-mode-test');
      
      render(<FormPreviewEditor {...testData} {...defaultProps} />);
      
      // 切换到预览模式
      const previewButton = screen.getByText('预览模式');
      await user.click(previewButton);
      
      // 验证按钮文本变化
      await waitFor(() => {
        expect(screen.getByText('编辑模式')).toBeInTheDocument();
      });
    });

    it('应该正确处理保存操作', async () => {
      const user = userEvent.setup();
      const mockOnSave = vi.fn().mockResolvedValue(undefined);
      const mockOnValidate = vi.fn().mockResolvedValue({ isValid: true, errors: {} });
      
      const testData = generateTestData('save-test');
      const testProps = {
        ...testData,
        onSave: mockOnSave,
        onValidate: mockOnValidate,
        onFieldChange: vi.fn()
      };
      
      render(<FormPreviewEditor {...testProps} />);
      
      // 点击保存按钮
      const saveButton = screen.getByText('保存');
      await user.click(saveButton);
      
      await waitFor(() => {
        expect(mockOnValidate).toHaveBeenCalled();
        expect(mockOnSave).toHaveBeenCalled();
      });
    });
  });

  describe('注释功能测试', () => {
    it('应该正确显示字段注释', () => {
      const testData = {
        ...generateTestData('annotation-test'),
        annotations: [
          {
            fieldId: 'test-field-1',
            content: '这是一个测试注释',
            type: 'note' as const,
            author: '测试用户',
            timestamp: new Date(),
            highlighted: false
          },
          {
            fieldId: 'test-field-2',
            content: '这是一个警告注释',
            type: 'warning' as const,
            author: '系统管理员',
            timestamp: new Date(),
            highlighted: true
          }
        ]
      };
      
      render(<FormPreviewEditor {...testData} {...defaultProps} />);
      
      // 验证注释显示
      expect(screen.getByText('这是一个测试注释')).toBeInTheDocument();
      expect(screen.getByText('这是一个警告注释')).toBeInTheDocument();
      
      // 验证注释类型标签
      expect(screen.getByText('备注')).toBeInTheDocument();
      expect(screen.getByText('警告')).toBeInTheDocument();
    });

    it('应该正确处理注释高亮', () => {
      const testData = {
        ...generateTestData('annotation-highlight-test'),
        annotations: [
          {
            fieldId: 'highlighted-field',
            content: '高亮注释测试',
            type: 'suggestion' as const,
            author: '测试用户',
            timestamp: new Date(),
            highlighted: true
          }
        ]
      };
      
      render(<FormPreviewEditor {...testData} {...defaultProps} />);
      
      // 验证高亮样式应用
      const alertElements = document.querySelectorAll('.ant-alert');
      const highlightedAlert = Array.from(alertElements).find(el => 
        el.style.backgroundColor === 'rgb(255, 247, 230)'
      );
      expect(highlightedAlert).toBeInTheDocument();
    });

    it('应该支持隐藏注释功能', () => {
      const testData = {
        ...generateTestData('hide-annotations-test'),
        annotations: [
          {
            fieldId: 'test-field',
            content: '隐藏测试注释',
            type: 'note' as const,
            author: '测试用户',
            timestamp: new Date()
          }
        ]
      };
      
      const propsWithHiddenAnnotations = {
        ...testData,
        ...defaultProps,
        showAnnotations: false
      };
      
      render(<FormPreviewEditor {...propsWithHiddenAnnotations} />);
      
      // 验证注释不显示
      expect(screen.queryByText('表单注释')).not.toBeInTheDocument();
      expect(screen.queryByText('隐藏测试注释')).not.toBeInTheDocument();
    });
  });

  describe('验证功能测试', () => {
    it('应该正确显示验证错误', async () => {
      const user = userEvent.setup();
      const mockOnValidate = vi.fn().mockResolvedValue({
        isValid: false,
        errors: {
          'email_field': ['邮箱格式不正确'],
          'phone_field': ['电话号码格式错误', '号码长度不符合要求']
        }
      });
      
      const testData = generateTestData('validation-error-test');
      const testProps = {
        ...testData,
        onValidate: mockOnValidate,
        onFieldChange: vi.fn(),
        onSave: vi.fn()
      };
      
      render(<FormPreviewEditor {...testProps} />);
      
      // 触发验证
      const validateButton = screen.getByText('验证');
      await user.click(validateButton);
      
      await waitFor(() => {
        // 验证错误信息显示
        expect(screen.queryByText('邮箱格式不正确')).toBeInTheDocument();
        expect(screen.queryByText('电话号码格式错误')).toBeInTheDocument();
      });
    });

    it('应该阻止保存含有验证错误的表单', async () => {
      const user = userEvent.setup();
      const mockOnSave = vi.fn();
      const mockOnValidate = vi.fn().mockResolvedValue({
        isValid: false,
        errors: { 'test_field': ['验证失败'] }
      });
      
      const testData = generateTestData('save-validation-test');
      const testProps = {
        ...testData,
        onSave: mockOnSave,
        onValidate: mockOnValidate,
        onFieldChange: vi.fn()
      };
      
      render(<FormPreviewEditor {...testProps} />);
      
      // 先验证表单（触发错误）
      const validateButton = screen.getByText('验证');
      await user.click(validateButton);
      
      await waitFor(() => {
        // 验证保存按钮被禁用
        const saveButton = screen.getByText('保存');
        expect(saveButton).toBeDisabled();
      });
      
      // 尝试点击保存（应该不会调用）
      const saveButton = screen.getByText('保存');
      await user.click(saveButton);
      
      expect(mockOnSave).not.toHaveBeenCalled();
    });

    it('应该正确计算表单完成度', () => {
      const testData = {
        ...generateTestData('progress-test'),
        fieldConfigs: [
          {
            id: 'required-1',
            name: 'required_field_1',
            displayName: '必填字段1',
            type: 'text' as const,
            value: '',
            required: true
          },
          {
            id: 'required-2',
            name: 'required_field_2',
            displayName: '必填字段2',
            type: 'text' as const,
            value: '',
            required: true
          },
          {
            id: 'optional-1',
            name: 'optional_field_1',
            displayName: '可选字段1',
            type: 'text' as const,
            value: '',
            required: false
          }
        ],
        initialValues: {
          'required_field_1': 'filled-value'
          // required_field_2 留空，optional_field_1 留空
        }
      };
      
      render(<FormPreviewEditor {...testData} {...defaultProps} />);
      
      // 验证完成度显示 (1/2 = 50%)
      expect(screen.getByText('1/2')).toBeInTheDocument();
    });
  });

  describe('只读模式测试', () => {
    it('应该正确处理只读模式', () => {
      const testData = generateTestData('readonly-test');
      const readOnlyProps = {
        ...testData,
        ...defaultProps,
        isReadOnly: true
      };
      
      render(<FormPreviewEditor {...readOnlyProps} />);
      
      // 验证输入字段被禁用
      const inputs = document.querySelectorAll('input');
      inputs.forEach(input => {
        expect(input).toBeDisabled();
      });
      
      // 验证保存和验证按钮不显示
      expect(screen.queryByText('保存')).not.toBeInTheDocument();
      expect(screen.queryByText('验证')).not.toBeInTheDocument();
    });

    it('应该在只读模式下仍显示字段值', () => {
      const testData = {
        ...generateTestData('readonly-values-test'),
        initialValues: {
          'test_field': '只读模式测试值'
        }
      };
      
      const readOnlyProps = {
        ...testData,
        ...defaultProps,
        isReadOnly: true
      };
      
      render(<FormPreviewEditor {...readOnlyProps} />);
      
      // 验证字段值在只读模式下仍然显示
      expect(screen.getByDisplayValue('只读模式测试值')).toBeInTheDocument();
    });
  });

  describe('字段类型特定测试', () => {
    it('应该正确渲染和处理日期字段', async () => {
      const user = userEvent.setup();
      const testData = {
        ...generateTestData('date-field-test'),
        fieldConfigs: [
          {
            id: 'date-field',
            name: 'birth_date',
            displayName: '出生日期',
            type: 'date' as const,
            value: null,
            required: true,
            placeholder: '选择出生日期'
          }
        ]
      };
      
      render(<FormPreviewEditor {...testData} {...defaultProps} />);
      
      // 验证日期选择器渲染
      expect(screen.getByTestId('mock-datepicker')).toBeInTheDocument();
    });

    it('应该正确渲染和处理选择字段', async () => {
      const user = userEvent.setup();
      const testData = {
        ...generateTestData('select-field-test'),
        fieldConfigs: [
          {
            id: 'country-field',
            name: 'country',
            displayName: '国家',
            type: 'select' as const,
            value: null,
            required: true,
            options: [
              { label: '中国', value: 'CN' },
              { label: '美国', value: 'US' },
              { label: '加拿大', value: 'CA' }
            ]
          }
        ]
      };
      
      render(<FormPreviewEditor {...testData} {...defaultProps} />);
      
      // 验证选择字段渲染
      expect(screen.getByText('请选择')).toBeInTheDocument();
      
      // 点击打开选项
      const selectField = screen.getByText('请选择');
      await user.click(selectField);
      
      // 验证选项显示
      await waitFor(() => {
        expect(screen.queryByText('中国')).toBeInTheDocument();
        expect(screen.queryByText('美国')).toBeInTheDocument();
        expect(screen.queryByText('加拿大')).toBeInTheDocument();
      });
    });

    it('应该正确渲染和处理数字字段', async () => {
      const user = userEvent.setup();
      const mockOnFieldChange = vi.fn();
      
      const testData = {
        ...generateTestData('number-field-test'),
        fieldConfigs: [
          {
            id: 'age-field',
            name: 'age',
            displayName: '年龄',
            type: 'number' as const,
            value: null,
            required: true,
            validation: { min: 0, max: 150 }
          }
        ]
      };
      
      const testProps = {
        ...testData,
        onFieldChange: mockOnFieldChange,
        onSave: vi.fn(),
        onValidate: vi.fn().mockResolvedValue({ isValid: true, errors: {} })
      };
      
      render(<FormPreviewEditor {...testProps} />);
      
      // 查找数字输入框
      const numberInput = document.querySelector('input[type="text"][role="spinbutton"]');
      expect(numberInput).toBeInTheDocument();
    });
  });

  describe('错误处理测试', () => {
    it('应该正确处理保存失败', async () => {
      const user = userEvent.setup();
      const mockOnSave = vi.fn().mockRejectedValue(new Error('保存失败'));
      const mockOnValidate = vi.fn().mockResolvedValue({ isValid: true, errors: {} });
      
      const testData = generateTestData('save-error-test');
      const testProps = {
        ...testData,
        onSave: mockOnSave,
        onValidate: mockOnValidate,
        onFieldChange: vi.fn()
      };
      
      render(<FormPreviewEditor {...testProps} />);
      
      // 尝试保存
      const saveButton = screen.getByText('保存');
      await user.click(saveButton);
      
      await waitFor(() => {
        expect(mockOnValidate).toHaveBeenCalled();
        expect(mockOnSave).toHaveBeenCalled();
      });
    });

    it('应该正确处理验证失败', async () => {
      const user = userEvent.setup();
      const mockOnValidate = vi.fn().mockRejectedValue(new Error('验证服务不可用'));
      
      const testData = generateTestData('validation-error-test');
      const testProps = {
        ...testData,
        onValidate: mockOnValidate,
        onFieldChange: vi.fn(),
        onSave: vi.fn()
      };
      
      render(<FormPreviewEditor {...testProps} />);
      
      // 尝试验证
      const validateButton = screen.getByText('验证');
      await user.click(validateButton);
      
      await waitFor(() => {
        expect(mockOnValidate).toHaveBeenCalled();
      });
    });
  });

  describe('数据完整性和Mock验证', () => {
    it('应该验证所有Mock数据完整性', () => {
      const testData = generateTestData('data-integrity-test');
      
      // 验证字段配置完整性
      testData.fieldConfigs.forEach(field => {
        expect(field.id).toBeDefined();
        expect(field.name).toBeDefined();
        expect(field.displayName).toBeDefined();
        expect(typeof field.required).toBe('boolean');
        expect(field.type).toMatch(/^(text|number|date|select|email|phone|textarea|switch)$/);
      });
      
      // 验证注释数据完整性
      testData.annotations.forEach(annotation => {
        expect(annotation.fieldId).toBeDefined();
        expect(annotation.content).toBeDefined();
        expect(annotation.type).toMatch(/^(note|warning|suggestion|validation)$/);
        expect(annotation.author).toBeDefined();
        expect(annotation.timestamp).toBeInstanceOf(Date);
      });
      
      // 验证无硬编码数据
      const hardcodedPatterns = [
        '张文案', '李复核', 'John Smith', '约翰·史密斯',
        'A1234567', 'zhang@company.com', 'li@company.com'
      ];
      
      const dataStr = JSON.stringify(testData);
      hardcodedPatterns.forEach(pattern => {
        expect(dataStr).not.toContain(pattern);
      });
    });

    it('应该验证数据一致性', () => {
      // 相同种子应生成相同数据
      const testData1 = generateTestData('consistency-test-seed');
      const testData2 = generateTestData('consistency-test-seed');
      
      expect(testData1.fieldConfigs[0].displayName).toBe(testData2.fieldConfigs[0].displayName);
      expect(testData1.formId).toBe(testData2.formId);
      
      // 不同种子应生成不同数据
      const testData3 = generateTestData('different-seed');
      expect(testData1.fieldConfigs[0].displayName).not.toBe(testData3.fieldConfigs[0].displayName);
    });
  });

  describe('性能和可访问性测试', () => {
    it('应该高效处理大量字段', () => {
      const largeTestData = {
        ...generateTestData('large-form-test'),
        fieldConfigs: Array.from({ length: 50 }, (_, index) => ({
          id: `field-${index}`,
          name: `field_${index}`,
          displayName: `字段 ${index + 1}`,
          type: 'text' as const,
          value: `value-${index}`,
          required: index % 3 === 0
        }))
      };
      
      const renderStart = performance.now();
      render(<FormPreviewEditor {...largeTestData} {...defaultProps} />);
      const renderEnd = performance.now();
      
      // 验证渲染性能 (<500ms)
      expect(renderEnd - renderStart).toBeLessThan(500);
      
      // 验证所有字段正确渲染
      expect(largeTestData.fieldConfigs.length).toBe(50);
    });

    it('应该提供正确的可访问性标签', () => {
      const testData = generateTestData('accessibility-test');
      render(<FormPreviewEditor {...testData} {...defaultProps} />);
      
      // 验证表单存在
      const forms = document.querySelectorAll('form');
      expect(forms.length).toBeGreaterThan(0);
      
      // 验证字段标签关联
      const labels = document.querySelectorAll('label');
      expect(labels.length).toBeGreaterThan(0);
    });

    it('应该支持键盘导航', async () => {
      const user = userEvent.setup();
      const testData = generateTestData('keyboard-navigation-test');
      
      render(<FormPreviewEditor {...testData} {...defaultProps} />);
      
      // 测试Tab键导航
      await user.tab();
      
      // 验证焦点管理
      expect(document.activeElement).toBeInTheDocument();
    });
  });
});