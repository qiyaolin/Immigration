/**
 * Frontend WebSocket Real-Time Integration Tests
 * 前端WebSocket实时集成测试
 */

import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, test, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import useWebSocket from '../hooks/useWebSocket';
import { SocketEvents } from '../../../backend/src/types/socket';

// Mock socket.io-client
const mockSocket = {
  connected: false,
  connect: vi.fn(() => {
    mockSocket.connected = true;
    // Trigger connect event immediately in mock
    const connectHandler = mockSocket.on.mock.calls.find(call => call[0] === 'connect')?.[1];
    if (connectHandler) {
      setTimeout(() => connectHandler(), 0);
    }
  }),
  disconnect: vi.fn(() => {
    mockSocket.connected = false;
  }),
  emit: vi.fn((event, data) => {
    if (!mockSocket.connected) {
      console.warn('Socket.IO is not connected, cannot emit:', event);
    }
  }),
  on: vi.fn(),
  off: vi.fn(),
  once: vi.fn()
};

vi.mock('socket.io-client', () => ({
  io: vi.fn(() => mockSocket)
}));

// Test component that uses WebSocket hook
const TestWebSocketComponent = ({ url, options = {} }: any) => {
  const [, forceUpdate] = React.useReducer(x => x + 1, 0);
  const {
    isConnected,
    isConnecting,
    error,
    reconnectCount,
    connect,
    disconnect,
    emit,
    on,
    off
  } = useWebSocket(url, options);

  // Force re-render to trigger state updates in controlled way
  React.useEffect(() => {
    forceUpdate();
  }, [isConnected, isConnecting, error, reconnectCount]);

  return (
    <div data-testid="websocket-test">
      <div data-testid="connection-status">
        {isConnecting ? 'connecting' : isConnected ? 'connected' : 'disconnected'}
      </div>
      <div data-testid="error">{error || 'no-error'}</div>
      <div data-testid="reconnect-count">{reconnectCount}</div>
      
      <button data-testid="connect-btn" onClick={connect}>
        Connect
      </button>
      <button data-testid="disconnect-btn" onClick={disconnect}>
        Disconnect
      </button>
      <button 
        data-testid="emit-btn" 
        onClick={() => emit('test-event', { message: 'test' })}
      >
        Emit Test Event
      </button>
      <button 
        data-testid="listen-btn" 
        onClick={() => on('test-response', (data) => console.log('Received:', data))}
      >
        Listen for Events
      </button>
      <button 
        data-testid="unlisten-btn" 
        onClick={() => off('test-response')}
      >
        Stop Listening
      </button>
    </div>
  );
};

describe('Frontend WebSocket Integration Tests', () => {
  const testUrl = 'http://localhost:3000';
  const testToken = 'test-jwt-token-123';

  beforeEach(() => {
    vi.clearAllMocks();
    mockSocket.connected = false;
  });

  describe('useWebSocket Hook Tests', () => {
    test('should initialize with correct default state', () => {
      render(<TestWebSocketComponent url={testUrl} options={{ autoConnect: false }} />);
      
      expect(screen.getByTestId('connection-status')).toHaveTextContent('disconnected');
      expect(screen.getByTestId('error')).toHaveTextContent('no-error');
      expect(screen.getByTestId('reconnect-count')).toHaveTextContent('0');
    });

    test('should handle connection with authentication token', async () => {
      const options = {
        auth: { token: testToken },
        autoConnect: false
      };

      render(<TestWebSocketComponent url={testUrl} options={options} />);
      
      // Simulate connection
      const connectBtn = screen.getByTestId('connect-btn');
      await userEvent.click(connectBtn);

      expect(mockSocket.connect).toHaveBeenCalled();
    });

    test('should handle connection state changes', async () => {
      const { rerender } = render(<TestWebSocketComponent url={testUrl} options={{ autoConnect: false }} />);
      
      // Simulate connecting state
      mockSocket.connected = false;
      
      // Simulate connected state
      mockSocket.connected = true;
      
      // Trigger connect event
      const connectHandler = mockSocket.on.mock.calls.find(call => call[0] === 'connect')?.[1];
      if (connectHandler) {
        await act(async () => {
          connectHandler();
        });
      }

      rerender(<TestWebSocketComponent url={testUrl} options={{ autoConnect: false }} />);
      
      await waitFor(() => {
        expect(screen.getByTestId('connection-status')).toHaveTextContent('connected');
      });
    });

    test('should handle connection errors gracefully', async () => {
      render(<TestWebSocketComponent url={testUrl} options={{ autoConnect: false }} />);
      
      // Simulate connection error
      const errorHandler = mockSocket.on.mock.calls.find(call => call[0] === 'connect_error')?.[1];
      if (errorHandler) {
        await act(async () => {
          errorHandler(new Error('Connection failed'));
        });
      }

      await waitFor(() => {
        expect(screen.getByTestId('error')).not.toHaveTextContent('no-error');
      });
    });

    test('should handle reconnection attempts', async () => {
      render(<TestWebSocketComponent url={testUrl} options={{ autoConnect: false }} />);
      
      // Simulate reconnection attempt
      const reconnectHandler = mockSocket.on.mock.calls.find(call => call[0] === 'reconnect_attempt')?.[1];
      if (reconnectHandler) {
        await act(async () => {
          reconnectHandler(1);
        });
      }

      await waitFor(() => {
        expect(screen.getByTestId('reconnect-count')).toHaveTextContent('1');
      });
    });

    test('should emit events correctly', async () => {
      render(<TestWebSocketComponent url={testUrl} options={{ autoConnect: false }} />);
      
      await act(async () => {
        mockSocket.connected = true;
      });
      
      const emitBtn = screen.getByTestId('emit-btn');
      
      await act(async () => {
        await userEvent.click(emitBtn);
      });
      
      expect(mockSocket.emit).toHaveBeenCalledWith('test-event', { message: 'test' });
    });

    test('should manage event listeners correctly', async () => {
      render(<TestWebSocketComponent url={testUrl} options={{ autoConnect: false }} />);
      
      const listenBtn = screen.getByTestId('listen-btn');
      const unlistenBtn = screen.getByTestId('unlisten-btn');
      
      await userEvent.click(listenBtn);
      expect(mockSocket.on).toHaveBeenCalledWith('test-response', expect.any(Function));
      
      await userEvent.click(unlistenBtn);
      expect(mockSocket.off).toHaveBeenCalledWith('test-response');
    });

    test('should handle disconnection cleanup', async () => {
      render(<TestWebSocketComponent url={testUrl} options={{ autoConnect: false }} />);
      
      const disconnectBtn = screen.getByTestId('disconnect-btn');
      await userEvent.click(disconnectBtn);
      
      expect(mockSocket.disconnect).toHaveBeenCalled();
    });
  });

  describe('Real-Time Collaboration Workflow Tests', () => {
    const CollaborationTestComponent = () => {
      const {
        isConnected,
        emit,
        on,
        off
      } = useWebSocket(testUrl, {
        auth: { token: testToken },
        autoConnect: false
      });

      const [sessionState, setSessionState] = React.useState({
        joined: false,
        lockedFields: [] as string[],
        participants: [] as any[],
        currentField: '',
        fieldValue: ''
      });

      React.useEffect(() => {
        if (!isConnected) return;

        // Set up collaboration event listeners with useCallback to prevent recreation
        const handleSessionJoined = React.useCallback((data: any) => {
          setSessionState(prev => ({ 
            ...prev, 
            joined: true,
            participants: data.participants || []
          }));
        }, []);

        const handleFieldLocked = React.useCallback((data: any) => {
          setSessionState(prev => ({
            ...prev,
            lockedFields: [...prev.lockedFields, data.fieldName]
          }));
        }, []);

        const handleFieldUnlocked = React.useCallback((data: any) => {
          setSessionState(prev => ({
            ...prev,
            lockedFields: prev.lockedFields.filter(f => f !== data.fieldName)
          }));
        }, []);

        const handleFieldUpdated = React.useCallback((data: any) => {
          setSessionState(prev => {
            if (data.fieldName === prev.currentField) {
              return { ...prev, fieldValue: data.value };
            }
            return prev;
          });
        }, []);

        const handleParticipantJoined = React.useCallback((data: any) => {
          setSessionState(prev => ({
            ...prev,
            participants: [...prev.participants, data]
          }));
        }, []);

        // Register handlers
        on(SocketEvents.REVIEW_SESSION_JOINED, handleSessionJoined);
        on(SocketEvents.FIELD_LOCKED, handleFieldLocked);
        on(SocketEvents.FIELD_UNLOCKED, handleFieldUnlocked);
        on(SocketEvents.FIELD_UPDATED, handleFieldUpdated);
        on(SocketEvents.PARTICIPANT_JOINED, handleParticipantJoined);

        return () => {
          // Cleanup listeners
          off(SocketEvents.REVIEW_SESSION_JOINED, handleSessionJoined);
          off(SocketEvents.FIELD_LOCKED, handleFieldLocked);
          off(SocketEvents.FIELD_UNLOCKED, handleFieldUnlocked);
          off(SocketEvents.FIELD_UPDATED, handleFieldUpdated);
          off(SocketEvents.PARTICIPANT_JOINED, handleParticipantJoined);
        };
      }, [isConnected, on, off]);

      const joinSession = () => {
        emit(SocketEvents.JOIN_REVIEW, {
          caseId: 'test-case-001',
          role: 'processor'
        });
      };

      const lockField = () => {
        const fieldName = 'test.collaboration_field';
        setSessionState(prev => ({ ...prev, currentField: fieldName }));
        emit(SocketEvents.FIELD_LOCK, {
          caseId: 'test-case-001',
          fieldName
        });
      };

      const updateField = () => {
        const currentField = sessionState.currentField;
        if (currentField) {
          emit(SocketEvents.FIELD_UPDATE, {
            caseId: 'test-case-001',
            fieldName: currentField,
            value: 'Updated collaboration value',
            timestamp: new Date()
          });
        }
      };

      const syncSession = () => {
        emit(SocketEvents.SYNC_REQUEST, {
          caseId: 'test-case-001'
        });
      };

      return (
        <div data-testid="collaboration-test">
          <div data-testid="session-joined">{sessionState.joined ? 'joined' : 'not-joined'}</div>
          <div data-testid="locked-fields">{sessionState.lockedFields.length}</div>
          <div data-testid="participants-count">{sessionState.participants.length}</div>
          <div data-testid="field-value">{sessionState.fieldValue || 'empty'}</div>
          
          <button data-testid="join-session-btn" onClick={joinSession}>
            Join Session
          </button>
          <button data-testid="lock-field-btn" onClick={lockField}>
            Lock Field
          </button>
          <button data-testid="update-field-btn" onClick={updateField}>
            Update Field
          </button>
          <button data-testid="sync-session-btn" onClick={syncSession}>
            Sync Session
          </button>
        </div>
      );
    };

    test('should handle complete collaboration workflow', async () => {
      // Mock WebSocket connection for this test
      mockSocket.connected = true;
      
      render(<CollaborationTestComponent />);
      
      // Wait for component to load
      await waitFor(() => {
        expect(screen.getByTestId('session-joined')).toHaveTextContent('not-joined');
      });
      
      // Join session
      const joinBtn = screen.getByTestId('join-session-btn');
      await userEvent.click(joinBtn);

      // Simulate session joined response
      const joinHandler = mockSocket.on.mock.calls.find(call => call[0] === SocketEvents.REVIEW_SESSION_JOINED)?.[1];
      if (joinHandler) {
        act(() => {
          joinHandler({
            caseId: 'test-case-001',
            role: 'processor',
            participants: []
          });
        });
      }

      await waitFor(() => {
        expect(screen.getByTestId('session-joined')).toHaveTextContent('joined');
      });

      // Lock field
      const lockBtn = screen.getByTestId('lock-field-btn');
      await userEvent.click(lockBtn);

      // Simulate field locked response
      const lockHandler = mockSocket.on.mock.calls.find(call => call[0] === SocketEvents.FIELD_LOCKED)?.[1];
      if (lockHandler) {
        act(() => {
          lockHandler({
            fieldName: 'test.collaboration_field',
            lockedBy: 'test-user-id',
            timestamp: new Date()
          });
        });
      }

      await waitFor(() => {
        expect(screen.getByTestId('locked-fields')).toHaveTextContent('1');
      });

      // Update field
      const updateBtn = screen.getByTestId('update-field-btn');
      await userEvent.click(updateBtn);

      // Simulate field updated response
      const updateHandler = mockSocket.on.mock.calls.find(call => call[0] === SocketEvents.FIELD_UPDATED)?.[1];
      if (updateHandler) {
        act(() => {
          updateHandler({
            fieldName: 'test.collaboration_field',
            value: 'Updated collaboration value',
            updatedBy: 'another-user-id'
          });
        });
      }

      await waitFor(() => {
        expect(screen.getByTestId('field-value')).toHaveTextContent('Updated collaboration value');
      });
    });

    test('should handle participant management', async () => {
      // Mock WebSocket as connected
      mockSocket.connected = true;
      
      render(<CollaborationTestComponent />);

      // Simulate participant joined
      const participantHandler = mockSocket.on.mock.calls.find(call => call[0] === SocketEvents.PARTICIPANT_JOINED)?.[1];
      if (participantHandler) {
        await act(async () => {
          participantHandler({
            userId: 'new-participant-id',
            role: 'reviewer',
            userInfo: { email: 'participant@test.com' }
          });
        });
      }

      await waitFor(() => {
        expect(screen.getByTestId('participants-count')).toHaveTextContent('1');
      });
    });

    test('should handle field unlock events', async () => {
      render(<CollaborationTestComponent />);
      
      mockSocket.connected = true;

      // First simulate a field lock
      const lockHandler = mockSocket.on.mock.calls.find(call => call[0] === SocketEvents.FIELD_LOCKED)?.[1];
      if (lockHandler) {
        await act(async () => {
          lockHandler({
            fieldName: 'test.unlock_field',
            lockedBy: 'test-user-id'
          });
        });
      }

      await waitFor(() => {
        expect(screen.getByTestId('locked-fields')).toHaveTextContent('1');
      });

      // Then simulate unlock
      const unlockHandler = mockSocket.on.mock.calls.find(call => call[0] === SocketEvents.FIELD_UNLOCKED)?.[1];
      if (unlockHandler) {
        unlockHandler({
          fieldName: 'test.unlock_field',
          unlockedBy: 'test-user-id'
        });
      }

      await waitFor(() => {
        expect(screen.getByTestId('locked-fields')).toHaveTextContent('0');
      });
    });
  });

  describe('Error Handling and Recovery', () => {
    const ErrorTestComponent = () => {
      const {
        isConnected,
        error,
        connect
      } = useWebSocket(testUrl, {
        autoConnect: false,
        reconnectionAttempts: 3
      });

      return (
        <div data-testid="error-test">
          <div data-testid="connection-status">
            {isConnected ? 'connected' : 'disconnected'}
          </div>
          <div data-testid="error-message">{error || 'no-error'}</div>
          <button data-testid="retry-connect-btn" onClick={connect}>
            Retry Connection
          </button>
        </div>
      );
    };

    test('should display connection errors to user', async () => {
      render(<ErrorTestComponent />);
      
      // Simulate connection error
      const errorHandler = mockSocket.on.mock.calls.find(call => call[0] === 'connect_error')?.[1];
      if (errorHandler) {
        act(() => {
          errorHandler(new Error('Authentication failed'));
        });
      }

      await waitFor(() => {
        expect(screen.getByTestId('error-message')).not.toHaveTextContent('no-error');
      });
    });

    test('should handle retry attempts', async () => {
      render(<ErrorTestComponent />);
      
      const retryBtn = screen.getByTestId('retry-connect-btn');
      await userEvent.click(retryBtn);
      
      expect(mockSocket.connect).toHaveBeenCalled();
    });
  });

  describe('Performance Monitoring Component', () => {
    const PerformanceTestComponent = () => {
      const [metrics, setMetrics] = React.useState({
        responseTime: 0,
        eventCount: 0,
        errorCount: 0
      });

      const {
        isConnected,
        emit,
        on
      } = useWebSocket(testUrl, {
        auth: { token: testToken }
      });

      React.useEffect(() => {
        if (!isConnected) return;

        const startTime = Date.now();
        let eventCount = 0;
        let errorCount = 0;

        const responseHandler = () => {
          eventCount++;
          setMetrics(prev => ({
            ...prev,
            responseTime: Date.now() - startTime,
            eventCount
          }));
        };

        const errorHandler = () => {
          errorCount++;
          setMetrics(prev => ({ ...prev, errorCount }));
        };

        on('test-response', responseHandler);
        on('error', errorHandler);

        return () => {
          // Cleanup listeners would happen here
        };
      }, [isConnected, on]);

      const runPerformanceTest = () => {
        const iterations = 10;
        for (let i = 0; i < iterations; i++) {
          emit('performance-test', { iteration: i, timestamp: Date.now() });
        }
      };

      return (
        <div data-testid="performance-test">
          <div data-testid="response-time">{metrics.responseTime}</div>
          <div data-testid="event-count">{metrics.eventCount}</div>
          <div data-testid="error-count">{metrics.errorCount}</div>
          <button data-testid="run-performance-btn" onClick={runPerformanceTest}>
            Run Performance Test
          </button>
        </div>
      );
    };

    test('should track response times', async () => {
      render(<PerformanceTestComponent />);
      
      mockSocket.connected = true;
      
      const runBtn = screen.getByTestId('run-performance-btn');
      await userEvent.click(runBtn);
      
      // Simulate rapid responses
      const responseHandler = mockSocket.on.mock.calls.find(call => call[0] === 'test-response')?.[1];
      if (responseHandler) {
        for (let i = 0; i < 5; i++) {
          setTimeout(() => responseHandler({ iteration: i }), i * 10);
        }
      }

      await waitFor(() => {
        expect(screen.getByTestId('event-count')).toHaveTextContent('5');
      }, { timeout: 1000 });
    });
  });

  describe('Multi-User Simulation Tests', () => {
    const MultiUserTestComponent = () => {
      const [users, setUsers] = React.useState<Array<{
        id: string;
        connected: boolean;
        role: string;
      }>>([]);

      const [sessionData, setSessionData] = React.useState({
        activeUsers: 0,
        lockedFields: [] as string[],
        recentUpdates: [] as Array<{ field: string; user: string; timestamp: Date }>
      });

      const {
        isConnected,
        emit,
        on
      } = useWebSocket(testUrl, {
        auth: { token: testToken }
      });

      React.useEffect(() => {
        if (!isConnected) return;

        // Simulate multi-user events
        const handlers = {
          [SocketEvents.PARTICIPANT_JOINED]: (data: any) => {
            setUsers(prev => [...prev, {
              id: data.userId,
              connected: true,
              role: data.role
            }]);
            setSessionData(prev => ({ ...prev, activeUsers: prev.activeUsers + 1 }));
          },

          [SocketEvents.PARTICIPANT_LEFT]: (data: any) => {
            setUsers(prev => prev.filter(u => u.id !== data.userId));
            setSessionData(prev => ({ ...prev, activeUsers: Math.max(0, prev.activeUsers - 1) }));
          },

          [SocketEvents.FIELD_UPDATED]: (data: any) => {
            setSessionData(prev => ({
              ...prev,
              recentUpdates: [...prev.recentUpdates.slice(-4), {
                field: data.fieldName,
                user: data.updatedBy,
                timestamp: new Date(data.timestamp)
              }]
            }));
          },

          [SocketEvents.SYNC_RESPONSE]: (data: any) => {
            setSessionData(prev => ({
              ...prev,
              activeUsers: data.participants?.length || 0,
              lockedFields: data.lockedFields?.map((f: any) => f.fieldName) || []
            }));
          }
        };

        Object.entries(handlers).forEach(([event, handler]) => {
          on(event, handler);
        });

      }, [isConnected, on]);

      const simulateUserJoin = () => {
        const handlers = mockSocket.on.mock.calls.find(call => call[0] === SocketEvents.PARTICIPANT_JOINED)?.[1];
        if (handlers) {
          handlers({
            userId: `user-${Date.now()}`,
            role: 'reviewer',
            userInfo: { email: 'simulated@test.com' }
          });
        }
      };

      const simulateFieldUpdate = () => {
        const updateHandler = mockSocket.on.mock.calls.find(call => call[0] === SocketEvents.FIELD_UPDATED)?.[1];
        if (updateHandler) {
          updateHandler({
            fieldName: 'simulation.test_field',
            value: 'Simulated update value',
            updatedBy: 'simulated-user',
            timestamp: new Date()
          });
        }
      };

      return (
        <div data-testid="multi-user-test">
          <div data-testid="active-users">{sessionData.activeUsers}</div>
          <div data-testid="locked-fields-count">{sessionData.lockedFields.length}</div>
          <div data-testid="recent-updates-count">{sessionData.recentUpdates.length}</div>
          <div data-testid="users-count">{users.length}</div>
          
          <button data-testid="simulate-join-btn" onClick={simulateUserJoin}>
            Simulate User Join
          </button>
          <button data-testid="simulate-update-btn" onClick={simulateFieldUpdate}>
            Simulate Field Update
          </button>
        </div>
      );
    };

    test('should handle multi-user participant management', async () => {
      render(<MultiUserTestComponent />);
      
      mockSocket.connected = true;

      const simulateBtn = screen.getByTestId('simulate-join-btn');
      await userEvent.click(simulateBtn);

      await waitFor(() => {
        expect(screen.getByTestId('users-count')).toHaveTextContent('1');
        expect(screen.getByTestId('active-users')).toHaveTextContent('1');
      });
    });

    test('should handle real-time field updates', async () => {
      render(<MultiUserTestComponent />);
      
      mockSocket.connected = true;

      const updateBtn = screen.getByTestId('simulate-update-btn');
      await userEvent.click(updateBtn);

      await waitFor(() => {
        expect(screen.getByTestId('recent-updates-count')).toHaveTextContent('1');
      });
    });
  });

  describe('WebSocket Hook Edge Cases', () => {
    test('should handle rapid connect/disconnect cycles', async () => {
      const { rerender } = render(<TestWebSocketComponent url={testUrl} />);
      
      const connectBtn = screen.getByTestId('connect-btn');
      const disconnectBtn = screen.getByTestId('disconnect-btn');

      // Rapid connect/disconnect cycles
      for (let i = 0; i < 3; i++) {
        await userEvent.click(connectBtn);
        await new Promise(resolve => setTimeout(resolve, 50));
        await userEvent.click(disconnectBtn);
        await new Promise(resolve => setTimeout(resolve, 50));
      }

      // Should handle gracefully without crashes
      expect(mockSocket.connect).toHaveBeenCalledTimes(4); // Initial + 3 manual
      expect(mockSocket.disconnect).toHaveBeenCalledTimes(4); // Cleanup + 3 manual
    });

    test('should handle page visibility changes', async () => {
      const { unmount } = render(<TestWebSocketComponent url={testUrl} />);
      
      // Simulate page becoming hidden
      Object.defineProperty(document, 'hidden', {
        value: true,
        writable: true
      });
      
      // Simulate visibility change event
      document.dispatchEvent(new Event('visibilitychange'));
      
      // Simulate page becoming visible again
      Object.defineProperty(document, 'hidden', {
        value: false,
        writable: true
      });
      
      document.dispatchEvent(new Event('visibilitychange'));

      // Should attempt reconnection when page becomes visible
      expect(mockSocket.connect).toHaveBeenCalled();
      
      unmount();
    });
  });
});