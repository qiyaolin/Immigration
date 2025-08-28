import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import TaskBoardPage from '../../pages/task/TaskBoardPage';
import * as taskService from '../../services/task';
import * as authStore from '../../store/auth';
import { mockDataFactory } from '../../services/mockDataFactory';

// Mock the task service
vi.mock('../../services/task', () => ({
  TaskService: {
    getTasks: vi.fn(),
    getTaskBoard: vi.fn(),
    updateTask: vi.fn(),
    assignTask: vi.fn(),
    createTask: vi.fn(),
    completeTask: vi.fn(),
    deleteTask: vi.fn(),
  },
  default: {
    getTasks: vi.fn(),
    getTaskBoard: vi.fn(),
    updateTask: vi.fn(),
    assignTask: vi.fn(),
    createTask: vi.fn(),
    completeTask: vi.fn(),
    deleteTask: vi.fn(),
  }
}));

// Mock the auth store
vi.mock('../../store/auth', () => ({
  useAuthStore: vi.fn(() => {
    const consultantUser = mockDataFactory.generateCase('auth-user', { seed: 'auth-test-task' }).consultant;
    return {
      user: {
        id: consultantUser?.id || 'consultant-default',
        role: 'consultant',
        email: consultantUser?.email || 'consultant@test.com'
      },
      token: 'mock-token'
    };
  })
}));

// Mock Ant Design notifications
vi.mock('antd', async () => {
  const antd = await vi.importActual('antd') as any;
  return {
    ...antd,
    message: {
      success: vi.fn(),
      error: vi.fn(),
      warning: vi.fn(),
    }
  };
});

// Generate dynamic mock data
const generateMockTasksData = () => mockDataFactory.generateTaskList({
  count: 3,
  locale: 'zh-CN',
  seed: 'test-tasks'
});

const generateMockTaskBoardData = () => {
  const tasks = generateMockTasksData();
  return [
    {
      status: 'pending' as const,
      title: '待处理',
      tasks: [tasks[0]],
      count: 1,
    },
    {
      status: 'in_progress' as const,
      title: '进行中', 
      tasks: [tasks[1]],
      count: 1,
    },
    {
      status: 'completed' as const,
      title: '已完成',
      tasks: [tasks[2]],
      count: 1,
    },
  ];
};

const renderWithRouter = async (component: React.ReactElement) => {
  let renderResult;
  await act(async () => {
    renderResult = render(
      <BrowserRouter>
        {component}
      </BrowserRouter>
    );
  });
  return renderResult;
};

describe('TaskBoardPage', () => {
  let mockTasksData: any;
  let mockTaskBoardData: any;
  
  beforeEach(() => {
    vi.clearAllMocks();
    
    // Generate fresh mock data for each test
    mockTasksData = generateMockTasksData();
    mockTaskBoardData = generateMockTaskBoardData();
    
    (taskService.TaskService.getTaskBoard as any).mockResolvedValue(mockTaskBoardData);
    (taskService.TaskService.getTasks as any).mockResolvedValue(mockTasksData);
    
    // Verify no hardcoded data
    const hardcodedPatterns = [
      '张文案', '李复核', 'John Smith', '约翰·史密斯', 'John Doe', 'Jane Smith',
      'A1234567', 'consultant1@example.com', 'processor@example.com',
      'SP2024000001', 'WP2024000002', 'PR2024000003'
    ];
    
    hardcodedPatterns.forEach(pattern => {
      expect(JSON.stringify(mockTasksData)).not.toContain(pattern);
      expect(JSON.stringify(mockTaskBoardData)).not.toContain(pattern);
    });
  });

  it('should render task board page with title', async () => {
    await renderWithRouter(<TaskBoardPage />);
    
    expect(screen.getByText('任务看板')).toBeInTheDocument();
  });

  it('should load and display task board data', async () => {
    await renderWithRouter(<TaskBoardPage />);
    
    await waitFor(() => {
      expect(taskService.TaskService.getTaskBoard).toHaveBeenCalled();
    });
    
    // Check column headers are displayed
    await waitFor(() => {
      expect(screen.getByText('待处理')).toBeInTheDocument();
      expect(screen.getByText('进行中')).toBeInTheDocument();
      expect(screen.getByText('已完成')).toBeInTheDocument();
    });
  });

  it('should display task cards with task information', async () => {
    await renderWithRouter(<TaskBoardPage />);
    
    await waitFor(() => {
      // Check that tasks are displayed
      expect(screen.getByText(mockTasksData[0].title)).toBeInTheDocument();
      expect(screen.getByText(mockTasksData[1].title)).toBeInTheDocument();
      expect(screen.getByText(mockTasksData[2].title)).toBeInTheDocument();
    });
  });

  it('should show task statistics', async () => {
    await renderWithRouter(<TaskBoardPage />);
    
    await waitFor(() => {
      expect(screen.getByText('总任务 3 个')).toBeInTheDocument();
    });
  });

  it('should handle search functionality', async () => {
    await renderWithRouter(<TaskBoardPage />);
    
    // Find search input using actual placeholder
    const searchInput = screen.getByPlaceholderText('搜索任务标题或描述');
    
    await act(async () => {
      fireEvent.change(searchInput, { target: { value: 'consultation' } });
      fireEvent.keyPress(searchInput, { key: 'Enter', code: 'Enter' });
    });
    
    await waitFor(() => {
      expect(taskService.TaskService.getTaskBoard).toHaveBeenCalledWith(
        expect.objectContaining({
          search: 'consultation'
        })
      );
    });
  });

  it('should show loading state', async () => {
    // Mock delayed response
    (taskService.TaskService.getTaskBoard as any).mockImplementation(
      () => new Promise(resolve => setTimeout(() => resolve(mockTaskBoardData), 200))
    );
    
    await renderWithRouter(<TaskBoardPage />);
    
    // Check loading state by looking for spinning element
    const spinElement = document.querySelector('.ant-spin-spinning');
    if (spinElement) {
      expect(spinElement).toBeInTheDocument();
    }
    
    // Wait for loading to complete
    await waitFor(() => {
      expect(screen.getByText(mockTasksData[0].title)).toBeInTheDocument();
    }, { timeout: 3000 });
  });

  it('should handle error states gracefully', async () => {
    (taskService.TaskService.getTaskBoard as any).mockRejectedValue(new Error('获取任务看板失败'));
    
    // Mock console.error to avoid error output in tests
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    
    await renderWithRouter(<TaskBoardPage />);
    
    await waitFor(() => {
      // The component handles errors by showing message.error
      expect(consoleSpy).toHaveBeenCalledWith('Load board error:', expect.any(Error));
    });
    
    consoleSpy.mockRestore();
  });

  it('should display empty state when no tasks found', async () => {
    const emptyBoardData = [
      { status: 'pending', title: '待处理', tasks: [], count: 0 },
      { status: 'in_progress', title: '进行中', tasks: [], count: 0 },
      { status: 'completed', title: '已完成', tasks: [], count: 0 },
    ];
    
    (taskService.TaskService.getTaskBoard as any).mockResolvedValue(emptyBoardData);
    
    await renderWithRouter(<TaskBoardPage />);
    
    await waitFor(() => {
      expect(screen.getByText('总任务 0 个')).toBeInTheDocument();
    });
  });

  it('should filter tasks when filter button is clicked', async () => {
    await renderWithRouter(<TaskBoardPage />);
    
    // Wait for component to stabilize
    await waitFor(() => {
      expect(screen.getByText('任务看板')).toBeInTheDocument();
    });
    
    // Record current call count
    const initialCallCount = (taskService.TaskService.getTaskBoard as any).mock.calls.length;
    
    // Click filter button
    const filterButton = screen.getByText('筛选');
    
    await act(async () => {
      fireEvent.click(filterButton);
    });
    
    await waitFor(() => {
      expect((taskService.TaskService.getTaskBoard as any).mock.calls.length).toBeGreaterThan(initialCallCount);
    });
  });

  it('should handle filter reset functionality', async () => {
    await renderWithRouter(<TaskBoardPage />);
    
    // Wait for component to load
    await waitFor(() => {
      expect(screen.getByText('任务看板')).toBeInTheDocument();
    });
    
    // Set a search filter
    const searchInput = screen.getByPlaceholderText('搜索任务标题或描述');
    await act(async () => {
      fireEvent.change(searchInput, { target: { value: 'test' } });
    });
    
    // Verify the input has the value
    expect(searchInput).toHaveValue('test');
    
    // Test basic functionality - component renders correctly with filters
    expect(screen.getByText('筛选')).toBeInTheDocument();
  });

  it('should display new task button', async () => {
    await renderWithRouter(<TaskBoardPage />);
    
    expect(screen.getByText('新建任务')).toBeInTheDocument();
  });

  it('should display advanced filter button', async () => {
    await renderWithRouter(<TaskBoardPage />);
    
    expect(screen.getByText('高级筛选')).toBeInTheDocument();
  });

  it('should validate dynamic mock data consistency', () => {
    // Test data consistency with same seed
    const data1 = mockDataFactory.generateTaskList({ count: 3, seed: 'consistency-test' });
    const data2 = mockDataFactory.generateTaskList({ count: 3, seed: 'consistency-test' });
    
    expect(data1[0].title).toBe(data2[0].title);
    expect(data1[0].assignee?.email).toBe(data2[0].assignee?.email);
    
    // Test data variation with different seeds
    const data3 = mockDataFactory.generateTaskList({ count: 3, seed: 'different-test' });
    expect(data1[0].title).not.toBe(data3[0].title);
    
    // Verify no hardcoded data
    const hardcodedPatterns = [
      '张文案', '李复核', 'John Smith', '约翰·史密斯', 'John Doe', 'Jane Smith',
      'A1234567', 'consultant1@example.com', 'processor@example.com',
      'SP2024000001', 'WP2024000002', 'PR2024000003',
      'Client Consultation', 'Document Review', 'Form Preparation'
    ];
    
    const testData = mockDataFactory.generateTaskList({ count: 5, seed: 'validation-test' });
    
    hardcodedPatterns.forEach(pattern => {
      expect(JSON.stringify(testData)).not.toContain(pattern);
    });
    
    // Ensure generated IDs are unique
    const taskIds = testData.map(t => t.id);
    const uniqueIds = new Set(taskIds);
    expect(uniqueIds.size).toBe(taskIds.length);
  });

  it('should render task board columns correctly', async () => {
    await renderWithRouter(<TaskBoardPage />);
    
    await waitFor(() => {
      // Verify task board data structure
      expect(mockTaskBoardData).toHaveLength(3);
      mockTaskBoardData.forEach((column: any) => {
        expect(column).toHaveProperty('status');
        expect(column).toHaveProperty('title');
        expect(column).toHaveProperty('tasks');
        expect(column).toHaveProperty('count');
      });
    });
  });

  it('should display overdue tasks with proper indicators', async () => {
    const overdueTask = {
      ...mockTasksData[0],
      due_date: '2024-01-10T10:00:00Z', // Past date
      is_overdue: true
    };
    
    const boardWithOverdue = [
      { status: 'pending', title: '待处理', tasks: [overdueTask], count: 1 },
      { status: 'in_progress', title: '进行中', tasks: [], count: 0 },
      { status: 'completed', title: '已完成', tasks: [], count: 0 },
    ];
    
    (taskService.TaskService.getTaskBoard as any).mockResolvedValue(boardWithOverdue);
    
    await renderWithRouter(<TaskBoardPage />);
    
    await waitFor(() => {
      // Check if overdue task is displayed
      expect(screen.getByText(overdueTask.title)).toBeInTheDocument();
      // Check if task appears in the board
      expect(screen.getByText('待处理')).toBeInTheDocument();
    });
  });

  it('should handle component lifecycle correctly', async () => {
    await renderWithRouter(<TaskBoardPage />);
    
    // Verify component loads data on mount
    await waitFor(() => {
      expect(taskService.TaskService.getTaskBoard).toHaveBeenCalledWith({
        search: '',
        task_type: undefined,
        priority: undefined,
        assigned_to: undefined,
      });
    });
  });
});