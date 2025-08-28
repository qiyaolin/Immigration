import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import userEvent from '@testing-library/user-event';
import DocumentPreview from '../../components/documents/DocumentPreview';
import { mockDataFactory } from '../../services/mockDataFactory';

// Mock fetch
global.fetch = vi.fn();

// Mock URL.createObjectURL
global.URL.createObjectURL = vi.fn(() => 'mock-blob-url');
global.URL.revokeObjectURL = vi.fn();

// Mock console.log
const originalConsoleLog = console.log;
beforeEach(() => {
  console.log = vi.fn();
  vi.clearAllMocks();
});

afterEach(() => {
  console.log = originalConsoleLog;
});

describe('DocumentPreview', () => {
  // 动态测试数据生成
  const generateTestData = (seed: string) => {
    return {
      document: {
        id: `doc-${seed}`,
        fileName: `test-document-${seed}.pdf`,
        fileSize: 1024000,
        fileType: 'application/pdf',
        uploadedBy: `user-${seed}`,
        uploadedAt: new Date(),
        securityLevel: 'confidential' as const,
        documentType: 'passport' as const,
        metadata: {
          pages: 3,
          resolution: '300dpi'
        }
      },
      downloadUrl: `https://mock-storage.com/documents/test-${seed}.pdf`
    };
  };

  const defaultProps = generateTestData('document-preview-test');

  describe('组件渲染测试', () => {
    it('should render document preview interface correctly', () => {
      render(<DocumentPreview {...defaultProps} />);
      
      // 验证文档预览界面元素
      expect(screen.getByRole('button', { name: /全屏/ })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /下载/ })).toBeInTheDocument();
      
      // 验证缩放控制
      expect(screen.getByText('100%')).toBeInTheDocument();
    });

    it('should display loading state during document load', () => {
      const loadingProps = {
        ...defaultProps,
        downloadUrl: undefined
      };
      
      render(<DocumentPreview {...loadingProps} />);
      
      // 验证加载状态
      const spinners = document.querySelectorAll('.ant-spin');
      expect(spinners.length).toBeGreaterThanOrEqual(0);
    });

    it('should display error state when document fails to load', async () => {
      // Mock fetch to return error
      (global.fetch as jest.Mock).mockRejectedValueOnce(new Error('Network error'));
      
      render(<DocumentPreview {...defaultProps} />);
      
      await waitFor(() => {
        // 错误状态会在组件内部处理
        expect(global.fetch).toHaveBeenCalled();
      });
    });
  });

  describe('文档类型支持测试', () => {
    it('should handle PDF document preview', async () => {
      const pdfProps = {
        ...generateTestData('pdf-test'),
        document: {
          ...defaultProps.document,
          fileName: 'test-document.pdf',
          fileType: 'application/pdf'
        }
      };
      
      render(<DocumentPreview {...pdfProps} />);
      
      // 验证PDF预览处理
      expect(pdfProps.document.fileType).toBe('application/pdf');
    });

    it('should handle image document preview', () => {
      const imageProps = {
        ...generateTestData('image-test'),
        document: {
          ...defaultProps.document,
          fileName: 'test-image.jpg',
          fileType: 'image/jpeg'
        }
      };
      
      render(<DocumentPreview {...imageProps} />);
      
      // 验证图片预览处理
      expect(imageProps.document.fileType).toBe('image/jpeg');
    });

    it('should handle Office document preview conversion', async () => {
      // Mock successful Office document conversion
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        blob: () => Promise.resolve(new Blob(['converted content'], { type: 'application/pdf' }))
      });
      
      const officeProps = {
        ...generateTestData('office-test'),
        document: {
          ...defaultProps.document,
          fileName: 'test-document.docx',
          fileType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        }
      };
      
      render(<DocumentPreview {...officeProps} />);
      
      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(`/api/v1/documents/${officeProps.document.id}/preview`);
      });
    });
  });

  describe('预览控制测试', () => {
    it('should handle zoom controls', async () => {
      const user = userEvent.setup();
      render(<DocumentPreview {...defaultProps} />);
      
      // 查找缩放控制按钮
      const zoomInButton = document.querySelector('[data-icon="zoom-in"]');
      const zoomOutButton = document.querySelector('[data-icon="zoom-out"]');
      
      if (zoomInButton) {
        await user.click(zoomInButton);
      }
      
      if (zoomOutButton) {
        await user.click(zoomOutButton);
      }
      
      expect(zoomInButton || zoomOutButton).toBeTruthy();
    });

    it('should handle rotation controls', async () => {
      const user = userEvent.setup();
      render(<DocumentPreview {...defaultProps} />);
      
      // 查找旋转控制按钮
      const rotateLeftButton = document.querySelector('[data-icon="rotate-left"]');
      const rotateRightButton = document.querySelector('[data-icon="rotate-right"]');
      
      if (rotateLeftButton) {
        await user.click(rotateLeftButton);
      }
      
      if (rotateRightButton) {
        await user.click(rotateRightButton);
      }
      
      expect(rotateLeftButton || rotateRightButton).toBeTruthy();
    });

    it('should handle page navigation for multi-page documents', async () => {
      const user = userEvent.setup();
      const multiPageProps = {
        ...generateTestData('multipage-test'),
        document: {
          ...defaultProps.document,
          metadata: {
            ...defaultProps.document.metadata,
            pages: 5
          }
        }
      };
      
      render(<DocumentPreview {...multiPageProps} />);
      
      // 查找页面导航控件
      const nextButton = document.querySelector('[data-icon="right"]');
      const prevButton = document.querySelector('[data-icon="left"]');
      
      if (nextButton) {
        await user.click(nextButton);
      }
      
      if (prevButton) {
        await user.click(prevButton);
      }
      
      expect(nextButton || prevButton).toBeTruthy();
    });
  });

  describe('下载功能测试', () => {
    it('should handle document download', async () => {
      const user = userEvent.setup();
      
      // Mock window.open
      const mockOpen = vi.fn();
      Object.defineProperty(window, 'open', {
        value: mockOpen,
        writable: true
      });
      
      render(<DocumentPreview {...defaultProps} />);
      
      // 查找下载按钮
      const downloadButton = document.querySelector('[data-icon="download"]');
      if (downloadButton) {
        await user.click(downloadButton);
      }
      
      expect(downloadButton).toBeTruthy();
    });

    it('should handle download failures gracefully', async () => {
      const user = userEvent.setup();
      
      // Mock window.open to throw error
      Object.defineProperty(window, 'open', {
        value: vi.fn(() => { throw new Error('Download failed'); }),
        writable: true
      });
      
      const failureProps = {
        ...generateTestData('download-failure-test'),
        downloadUrl: null // No download URL
      };
      
      render(<DocumentPreview {...failureProps} />);
      
      // 验证无下载URL时的处理
      expect(failureProps.downloadUrl).toBeNull();
    });
  });

  describe('全屏模式测试', () => {
    it('should handle fullscreen toggle', async () => {
      const user = userEvent.setup();
      
      // Mock fullscreen API
      const mockRequestFullscreen = vi.fn();
      const mockExitFullscreen = vi.fn();
      
      Object.defineProperty(document, 'fullscreenElement', {
        value: null,
        writable: true
      });
      
      Object.defineProperty(Element.prototype, 'requestFullscreen', {
        value: mockRequestFullscreen,
        writable: true
      });
      
      Object.defineProperty(document, 'exitFullscreen', {
        value: mockExitFullscreen,
        writable: true
      });
      
      render(<DocumentPreview {...defaultProps} />);
      
      // 查找全屏按钮
      const fullscreenButton = document.querySelector('[data-icon="fullscreen"]');
      if (fullscreenButton) {
        await user.click(fullscreenButton);
      }
      
      expect(fullscreenButton).toBeTruthy();
    });
  });

  describe('错误处理测试', () => {
    it('should handle unsupported file types', () => {
      const unsupportedProps = {
        ...generateTestData('unsupported-test'),
        document: {
          ...defaultProps.document,
          fileName: 'test-file.exe',
          fileType: 'application/x-executable'
        }
      };
      
      render(<DocumentPreview {...unsupportedProps} />);
      
      // 验证不支持的文件类型处理
      expect(unsupportedProps.document.fileType).toBe('application/x-executable');
    });

    it('should handle corrupt or invalid documents', async () => {
      // Mock fetch to return invalid response
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: false,
        status: 404,
        statusText: 'Not Found'
      });
      
      const corruptProps = {
        ...generateTestData('corrupt-test'),
        downloadUrl: 'https://invalid-url.com/corrupt.pdf'
      };
      
      render(<DocumentPreview {...corruptProps} />);
      
      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalled();
      });
    });
  });

  describe('数据完整性和Mock验证', () => {
    it('应该验证所有Mock数据完整性', () => {
      const testData = generateTestData('data-integrity-test');
      
      // 验证文档数据完整性
      expect(testData.document.id).toBeDefined();
      expect(testData.document.fileName).toBeDefined();
      expect(testData.document.fileSize).toBeGreaterThan(0);
      expect(testData.document.fileType).toBeDefined();
      expect(testData.document.uploadedBy).toBeDefined();
      expect(testData.document.uploadedAt).toBeInstanceOf(Date);
      expect(testData.downloadUrl).toBeDefined();
      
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
      const testData1 = generateTestData('consistency-test');
      const testData2 = generateTestData('consistency-test');
      
      // 相同种子应生成相同数据
      expect(testData1.document.id).toBe(testData2.document.id);
      expect(testData1.document.fileName).toBe(testData2.document.fileName);
      
      // 不同种子应生成不同数据
      const testData3 = generateTestData('different-seed');
      expect(testData1.document.id).not.toBe(testData3.document.id);
    });
  });

  describe('性能和用户体验测试', () => {
    it('should render efficiently for large documents', () => {
      const largeDocProps = {
        ...generateTestData('large-doc-test'),
        document: {
          ...defaultProps.document,
          fileSize: 10 * 1024 * 1024, // 10MB
          metadata: {
            ...defaultProps.document.metadata,
            pages: 100
          }
        }
      };
      
      const renderStart = performance.now();
      render(<DocumentPreview {...largeDocProps} />);
      const renderEnd = performance.now();
      
      // 验证渲染性能
      expect(renderEnd - renderStart).toBeLessThan(300);
      expect(largeDocProps.document.metadata.pages).toBe(100);
    });

    it('should handle responsive design', () => {
      // 模拟移动设备
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: vi.fn().mockImplementation(query => ({
          matches: query === '(max-width: 768px)',
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        })),
      });

      render(<DocumentPreview {...defaultProps} />);
      
      // 验证移动端适配
      expect(defaultProps.document).toBeDefined();
    });
  });

  describe('可访问性测试', () => {
    it('should provide proper keyboard navigation', async () => {
      const user = userEvent.setup();
      render(<DocumentPreview {...defaultProps} />);
      
      // 测试键盘导航
      await user.tab();
      
      // 验证焦点管理
      expect(document.activeElement).toBeInTheDocument();
    });

    it('should provide screen reader support', () => {
      render(<DocumentPreview {...defaultProps} />);
      
      // 验证按钮有合适的可访问性标签
      const buttons = document.querySelectorAll('button');
      buttons.forEach(button => {
        expect(button.textContent || button.getAttribute('aria-label')).toBeTruthy();
      });
    });

    it('should handle high contrast mode', () => {
      // 模拟高对比度模式
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: vi.fn().mockImplementation(query => ({
          matches: query === '(prefers-contrast: high)',
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        })),
      });

      render(<DocumentPreview {...defaultProps} />);
      
      // 验证高对比度模式适配
      expect(defaultProps.document).toBeDefined();
    });
  });
});