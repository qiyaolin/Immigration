import { SocketServer } from '../websocket/socketServer';
import { SocketEvents, AnnotationEventData, AnnotationResolvedData } from '../types/socket';
import { Annotation } from '../models/Annotation';

export class AnnotationNotificationService {
  private socketServer: SocketServer | null = null;

  /**
   * Set the socket server instance
   */
  setSocketServer(socketServer: SocketServer): void {
    this.socketServer = socketServer;
  }

  /**
   * Notify about annotation creation
   */
  notifyAnnotationCreated(annotation: Annotation, documentId: string): void {
    if (!this.socketServer) {
      console.warn('Socket server not initialized for annotation notifications');
      return;
    }

    const eventData: AnnotationEventData = {
      documentId,
      annotationId: annotation.id,
      annotationType: annotation.annotation_type,
      severity: annotation.severity,
      pageNumber: annotation.page_number || undefined,
      positionX: annotation.position_x || undefined,
      positionY: annotation.position_y || undefined,
      content: annotation.content,
      createdBy: annotation.created_by,
      timestamp: annotation.created_at
    };

    // Emit to document-specific room
    this.socketServer.getIO().to(`document-${documentId}`).emit(SocketEvents.ANNOTATION_CREATED, eventData);
    
    // Emit to case-specific room if available
    if (annotation.document?.case_id) {
      this.socketServer.getIO().to(`case-${annotation.document.case_id}`).emit(SocketEvents.ANNOTATION_CREATED, eventData);
    }
  }

  /**
   * Notify about annotation update
   */
  notifyAnnotationUpdated(annotation: Annotation, documentId: string): void {
    if (!this.socketServer) {
      console.warn('Socket server not initialized for annotation notifications');
      return;
    }

    const eventData: AnnotationEventData = {
      documentId,
      annotationId: annotation.id,
      annotationType: annotation.annotation_type,
      severity: annotation.severity,
      pageNumber: annotation.page_number || undefined,
      positionX: annotation.position_x || undefined,
      positionY: annotation.position_y || undefined,
      content: annotation.content,
      createdBy: annotation.created_by,
      timestamp: annotation.updated_at
    };

    // Emit to document-specific room
    this.socketServer.getIO().to(`document-${documentId}`).emit(SocketEvents.ANNOTATION_UPDATED, eventData);
    
    // Emit to case-specific room if available
    if (annotation.document?.case_id) {
      this.socketServer.getIO().to(`case-${annotation.document.case_id}`).emit(SocketEvents.ANNOTATION_UPDATED, eventData);
    }
  }

  /**
   * Notify about annotation resolution
   */
  notifyAnnotationResolved(annotation: Annotation, documentId: string): void {
    if (!this.socketServer) {
      console.warn('Socket server not initialized for annotation notifications');
      return;
    }

    const eventData: AnnotationResolvedData = {
      annotationId: annotation.id,
      resolvedBy: annotation.resolved_by!,
      resolvedAt: annotation.resolved_at!,
      resolutionComment: annotation.resolution_comment || undefined
    };

    // Emit to document-specific room
    this.socketServer.getIO().to(`document-${documentId}`).emit(SocketEvents.ANNOTATION_RESOLVED, eventData);
    
    // Emit to case-specific room if available
    if (annotation.document?.case_id) {
      this.socketServer.getIO().to(`case-${annotation.document.case_id}`).emit(SocketEvents.ANNOTATION_RESOLVED, eventData);
    }
  }

  /**
   * Notify about annotation deletion
   */
  notifyAnnotationDeleted(annotationId: string, documentId: string, caseId?: string): void {
    if (!this.socketServer) {
      console.warn('Socket server not initialized for annotation notifications');
      return;
    }

    const eventData = {
      annotationId,
      documentId,
      deletedAt: new Date()
    };

    // Emit to document-specific room
    this.socketServer.getIO().to(`document-${documentId}`).emit(SocketEvents.ANNOTATION_DELETED, eventData);
    
    // Emit to case-specific room if available
    if (caseId) {
      this.socketServer.getIO().to(`case-${caseId}`).emit(SocketEvents.ANNOTATION_DELETED, eventData);
    }
  }

  /**
   * Join document room for annotation notifications
   */
  joinDocumentRoom(socketId: string, documentId: string): void {
    if (!this.socketServer) {
      console.warn('Socket server not initialized for annotation notifications');
      return;
    }

    const socket = this.socketServer.getIO().sockets.sockets.get(socketId);
    if (socket) {
      socket.join(`document-${documentId}`);
    }
  }

  /**
   * Leave document room
   */
  leaveDocumentRoom(socketId: string, documentId: string): void {
    if (!this.socketServer) {
      console.warn('Socket server not initialized for annotation notifications');
      return;
    }

    const socket = this.socketServer.getIO().sockets.sockets.get(socketId);
    if (socket) {
      socket.leave(`document-${documentId}`);
    }
  }
}

// Export singleton instance
export const annotationNotificationService = new AnnotationNotificationService();