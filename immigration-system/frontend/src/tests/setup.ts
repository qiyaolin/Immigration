import { beforeAll, afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import '@testing-library/jest-dom';

// Configure dayjs for tests
import dayjs from '../utils/dayjs';
import 'dayjs/locale/zh-cn';

// Ensure dayjs locale is set for test environment
dayjs.locale('zh-cn');

// Configure antd for test environment
import { ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';

// Mock DatePicker and TextArea to avoid dayjs configuration issues in tests
vi.mock('antd', async () => {
  const actual = await vi.importActual('antd') as any;
  return {
    ...actual,
    DatePicker: vi.fn((props: any) => {
      const React = require('react');
      return React.createElement('input', {
        'data-testid': 'mock-datepicker',
        placeholder: props.placeholder || '选择日期',
        disabled: props.disabled,
        onClick: props.onFocus,
        onFocus: props.onFocus,
        onBlur: props.onBlur,
        style: props.style,
        ...props
      });
    }),
    Input: {
      ...actual.Input,
      TextArea: vi.fn((props: any) => {
        const React = require('react');
        return React.createElement('textarea', {
          'data-testid': 'mock-textarea',
          placeholder: props.placeholder,
          disabled: props.disabled,
          value: props.value || '',
          onChange: props.onChange,
          onKeyPress: props.onKeyPress,
          style: { ...props.style, height: 'auto', minHeight: '32px' },
          rows: 2,
          ...props
        });
      })
    },
    Spin: vi.fn((props: any) => {
      const React = require('react');
      const children = props.children;
      if (!children && props.tip) {
        // When there are no children but a tip, render the tip
        return React.createElement('div', {
          'data-testid': 'mock-spin',
          className: 'ant-spin'
        }, props.tip);
      }
      // When there are children, wrap them
      return React.createElement('div', {
        'data-testid': 'mock-spin',
        className: 'ant-spin',
        style: props.style
      }, children || React.createElement('div', { className: 'ant-spin-dot' }));
    })
  };
});

// Mock window.matchMedia
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});

// Mock window.getComputedStyle
Object.defineProperty(window, 'getComputedStyle', {
  value: () => ({
    getPropertyValue: () => '',
  }),
});

// Mock IntersectionObserver
global.IntersectionObserver = class IntersectionObserver {
  root: Element | null = null;
  rootMargin: string = '';
  thresholds: ReadonlyArray<number> = [];
  
  constructor() {}
  observe() {}
  disconnect() {}
  unobserve() {}
  takeRecords(): IntersectionObserverEntry[] { return []; }
};

// Mock ResizeObserver with proper dimension calculation
global.ResizeObserver = class ResizeObserver {
  constructor(callback?: ResizeObserverCallback) {
    // Immediately trigger callback with mock dimensions
    if (callback) {
      setTimeout(() => {
        callback([{
          target: {} as Element,
          contentRect: {
            width: 300,
            height: 100,
            top: 0,
            left: 0,
            bottom: 100,
            right: 300,
            x: 0,
            y: 0,
            toJSON: () => ({})
          },
          borderBoxSize: [{
            inlineSize: 300,
            blockSize: 100
          }],
          contentBoxSize: [{
            inlineSize: 300,
            blockSize: 100
          }],
          devicePixelContentBoxSize: [{
            inlineSize: 300,
            blockSize: 100
          }]
        } as ResizeObserverEntry], this);
      }, 0);
    }
  }
  observe() {}
  disconnect() {}
  unobserve() {}
};

// Mock localStorage
const localStorageMock = {
  getItem: (key: string) => null,
  setItem: (key: string, value: string) => {},
  removeItem: (key: string) => {},
  clear: () => {},
};

Object.defineProperty(window, 'localStorage', {
  value: localStorageMock
});

// Mock sessionStorage
Object.defineProperty(window, 'sessionStorage', {
  value: localStorageMock
});

// Clean up after each test
afterEach(() => {
  cleanup();
});

// Setup global test environment
beforeAll(() => {
  // Any global setup can go here
});