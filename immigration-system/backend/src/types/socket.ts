import { Socket } from 'socket.io';
import { User } from '../models/User';

// Socket Events Enum
export enum SocketEvents {
  // Connection events
  CONNECT = 'connect',
  CONNECTED = 'connected',
  FORCE_DISCONNECT = 'force-disconnect',
  DISCONNECT = 'disconnect',
  JOIN_REVIEW = 'join-review',
  JOIN_CASE_SESSION = 'join-case-session',
  LEAVE_CASE_SESSION = 'leave-case-session',
  UPDATE_FIELD = 'update-field',
  LOCK_FIELD = 'lock-field',
  UNLOCK_FIELD = 'unlock-field',
  USER_JOINED_SESSION = 'user-joined-session',
  USER_LEFT_SESSION = 'user-left-session',
  SESSION_STATE = 'session-state',
  LEAVE_REVIEW = 'leave-review',
  
  // Authentication events
  AUTHENTICATE = 'authenticate',
  AUTHENTICATION_SUCCESS = 'authentication-success',
  AUTHENTICATION_ERROR = 'authentication-error',
  
  // Collaboration events
  FIELD_LOCK = 'field-lock',
  FIELD_UNLOCK = 'field-unlock',
  FIELD_UPDATE = 'field-update',
  FIELD_LOCKED = 'field-locked',
  FIELD_UNLOCKED = 'field-unlocked',
  FIELD_UPDATED = 'field-updated',
  FIELD_LOCK_DENIED = 'field-lock-denied',
  FIELD_UPDATE_DENIED = 'field-update-denied',
  
  // Participant events
  PARTICIPANT_JOINED = 'participant-joined',
  PARTICIPANT_LEFT = 'participant-left',
  PARTICIPANT_DISCONNECTED = 'participant-disconnected',
  
  // Session events
  REVIEW_SESSION_JOINED = 'review-session-joined',
  REVIEW_SESSION_CREATED = 'review-session-created',
  REVIEW_SESSION_ENDED = 'review-session-ended',
  
  // Annotation events
  ANNOTATION_CREATE = 'annotation-create',
  ANNOTATION_UPDATE = 'annotation-update',
  ANNOTATION_RESOLVE = 'annotation-resolve',
  ANNOTATION_DELETE = 'annotation-delete',
  ANNOTATION_CREATED = 'annotation-created',
  ANNOTATION_UPDATED = 'annotation-updated',
  ANNOTATION_RESOLVED = 'annotation-resolved',
  ANNOTATION_DELETED = 'annotation-deleted',
  
  // Sync events
  SYNC_REQUEST = 'sync-request',
  SYNC_RESPONSE = 'sync-response',
  CONFLICT_DETECTED = 'conflict-detected',
  
  // Heartbeat events
  HEARTBEAT = 'heartbeat',
  HEARTBEAT_ACK = 'heartbeat-ack',
  PING = 'ping',
  PONG = 'pong',
  
  // Error events
  ERROR = 'error',
  WARNING = 'warning'
}

// Extended Socket interface with authentication
export interface AuthenticatedSocket extends Socket {
  userId?: string;
  user?: User;
}

// Collaboration session interfaces
export interface SessionParticipant {
  userId: string;
  email: string;
  role: string;
  joinedAt: Date;
  isActive: boolean;
  lastActivity: Date;
}

export interface CollaborationSession {
  caseId: string;
  documentId: string;
  participants: SessionParticipant[];
  lockedFields: Record<string, string>;
  lastActivity: Date;
  sessionKey: string;
}

export interface FieldUpdate {
  fieldName: string;
  fieldValue: any;
  updatedBy: {
    userId: string;
    email: string;
    role: string;
  };
  timestamp: Date;
  sessionKey: string;
}

export interface SocketUser {
  userId: string;
  email: string;
  role: string;
}

// Review session interfaces
export interface ReviewParticipant {
  userId: string;
  socketId: string;
  role: 'processor' | 'reviewer';
  joinedAt: Date;
  lastActivity: Date;
}

export interface ReviewSession {
  caseId: string;
  sessionId: string;
  participants: {
    primary?: ReviewParticipant;
    reviewer?: ReviewParticipant;
  };
  lockedFields: Map<string, FieldLock>;
  sessionStarted: Date;
  lastActivity: Date;
  status: 'active' | 'paused' | 'completed' | 'expired';
  metadata?: {
    documentId?: string;
    formId?: string;
    reviewType: 'document' | 'form' | 'case';
  };
}

export interface FieldLock {
  userId: string;
  fieldName: string;
  timestamp: Date;
  lockType: 'edit' | 'review';
  expiresAt: Date;
}

// Event data interfaces
export interface JoinReviewData {
  caseId: string;
  role: 'processor' | 'reviewer';
  reviewType?: 'document' | 'form' | 'case';
  documentId?: string;
  formId?: string;
}

export interface LeaveReviewData {
  caseId: string;
  reason?: 'manual' | 'timeout' | 'error';
}

export interface FieldLockData {
  caseId: string;
  fieldName: string;
  lockType?: 'edit' | 'review';
}

export interface FieldUnlockData {
  caseId: string;
  fieldName: string;
}

export interface FieldUpdateData {
  caseId: string;
  fieldName: string;
  value: any;
  timestamp: Date;
  metadata?: {
    previousValue?: any;
    updateType: 'edit' | 'correction' | 'annotation';
  };
}

export interface SyncRequestData {
  caseId: string;
  requestedData?: ('participants' | 'lockedFields' | 'sessionState')[];
}

export interface SyncResponseData {
  caseId: string;
  participants: ReviewParticipant[];
  lockedFields: Array<{
    fieldName: string;
    lockedBy: string;
    timestamp: Date;
    lockType: 'edit' | 'review';
  }>;
  sessionState: {
    status: ReviewSession['status'];
    lastActivity: Date;
    sessionDuration: number;
  };
  error?: string;
}

// Socket response interfaces
export interface ReviewSessionJoinedResponse {
  caseId: string;
  sessionId: string;
  role: 'processor' | 'reviewer';
  participants: number;
  lockedFields: Array<{
    fieldName: string;
    lockedBy: string;
    timestamp: Date;
    lockType: 'edit' | 'review';
  }>;
  sessionInfo: {
    started: Date;
    lastActivity: Date;
    status: ReviewSession['status'];
  };
}

export interface ParticipantJoinedNotification {
  userId: string;
  role: 'processor' | 'reviewer';
  userInfo: {
    email: string;
    role: string;
    name?: string;
  };
  joinedAt: Date;
}

export interface ParticipantLeftNotification {
  userId: string;
  userInfo: {
    email: string;
    name?: string;
  };
  leftAt: Date;
  reason?: 'manual' | 'timeout' | 'disconnect';
}

export interface FieldLockedNotification {
  fieldName: string;
  lockedBy: string;
  timestamp: Date;
  lockType: 'edit' | 'review';
  expiresAt: Date;
}

export interface FieldUnlockedNotification {
  fieldName: string;
  unlockedBy: string;
  unlockedAt: Date;
  reason?: 'manual' | 'timeout' | 'user_disconnected' | 'session_ended';
}

export interface FieldUpdatedNotification {
  fieldName: string;
  value: any;
  updatedBy: string;
  timestamp: Date;
  metadata?: {
    previousValue?: any;
    updateType: 'edit' | 'correction' | 'annotation';
  };
}

export interface ConflictDetectedNotification {
  caseId: string;
  fieldName: string;
  conflictType: 'concurrent_edit' | 'version_mismatch' | 'lock_timeout';
  participants: string[];
  conflictData: {
    serverValue: any;
    clientValue: any;
    timestamp: Date;
  };
  resolution?: 'auto_resolved' | 'requires_manual_resolution';
}

// Error interfaces
export interface SocketErrorResponse {
  code: string;
  message: string;
  details?: any;
  timestamp: Date;
}

export interface FieldLockDeniedResponse {
  fieldName: string;
  lockedBy: string;
  timestamp: Date;
  lockType: 'edit' | 'review';
  reason: 'already_locked' | 'permission_denied' | 'session_expired';
}

export interface FieldUpdateDeniedResponse {
  fieldName: string;
  reason: 'field_not_locked' | 'permission_denied' | 'validation_failed' | 'concurrent_modification';
  details?: string;
}

// Heartbeat and monitoring
export interface HeartbeatResponse {
  timestamp: Date;
  sessionActive: boolean;
  serverTime: Date;
  latency?: number;
}

// Socket middleware types
export interface SocketAuthPayload {
  userId: string;
  email: string;
  role: string;
  iat: number;
  exp: number;
}

export interface SocketConnectionInfo {
  userId: string;
  socketId: string;
  connectedAt: Date;
  lastActivity: Date;
  clientInfo: {
    userAgent?: string;
    ip?: string;
    version?: string;
  };
}

// Session management types
export interface SessionManager {
  createSession(caseId: string, initiatorId: string): ReviewSession;
  joinSession(sessionId: string, userId: string, role: 'processor' | 'reviewer'): boolean;
  leaveSession(sessionId: string, userId: string): boolean;
  getSession(caseId: string): ReviewSession | undefined;
  endSession(sessionId: string, reason?: string): boolean;
  cleanupExpiredSessions(): number;
}

// Room management types
export interface RoomInfo {
  roomId: string;
  caseId: string;
  participants: string[];
  createdAt: Date;
  lastActivity: Date;
}

// Configuration types
export interface SocketServerConfig {
  cors: {
    origin: string;
    methods: string[];
    credentials: boolean;
  };
  heartbeat: {
    interval: number;
    timeout: number;
  };
  session: {
    timeout: number;
    cleanupInterval: number;
  };
  fieldLock: {
    timeout: number;
    maxLocks: number;
  };
}

// Annotation event interfaces
export interface AnnotationEventData {
  documentId: string;
  annotationId: string;
  annotationType: 'required' | 'suggestion' | 'question' | 'resolved' | 'info';
  severity: 'low' | 'medium' | 'high' | 'critical';
  pageNumber?: number;
  positionX?: number;
  positionY?: number;
  content: string;
  createdBy: string;
  timestamp: Date;
}

export interface AnnotationResolvedData {
  annotationId: string;
  resolvedBy: string;
  resolvedAt: Date;
  resolutionComment?: string;
}