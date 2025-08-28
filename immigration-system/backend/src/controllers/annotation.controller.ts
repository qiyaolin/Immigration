import { Request, Response } from 'express';
import { AnnotationService, CreateAnnotationDto, UpdateAnnotationDto, ResolveAnnotationDto, AnnotationSearchFilters } from '../services/annotation.service';
import { AuthRequest } from '../middlewares/auth';
import { AnnotationType, AnnotationSeverity, AnnotationStatus } from '../models/Annotation';

export class AnnotationController {
  private annotationService: AnnotationService;

  constructor() {
    this.annotationService = new AnnotationService();
  }

  /**
   * Create a new annotation
   * POST /api/v1/annotations
   */
  createAnnotation = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({
          success: false,
          message: 'User not authenticated'
        });
        return;
      }

      const annotationData: CreateAnnotationDto = req.body;

      // Validate required fields
      if (!annotationData.document_id || !annotationData.content || !annotationData.annotation_type) {
        res.status(400).json({
          success: false,
          message: 'Missing required fields: document_id, content, annotation_type'
        });
        return;
      }

      // Validate annotation type
      const validTypes: AnnotationType[] = ['required', 'suggestion', 'question', 'resolved', 'info'];
      if (!validTypes.includes(annotationData.annotation_type)) {
        res.status(400).json({
          success: false,
          message: 'Invalid annotation type'
        });
        return;
      }

      // Validate severity if provided
      if (annotationData.severity) {
        const validSeverities: AnnotationSeverity[] = ['low', 'medium', 'high', 'critical'];
        if (!validSeverities.includes(annotationData.severity)) {
          res.status(400).json({
            success: false,
            message: 'Invalid severity level'
          });
          return;
        }
      }

      const annotation = await this.annotationService.createAnnotation(annotationData, userId);

      res.status(201).json({
        success: true,
        message: 'Annotation created successfully',
        data: annotation
      });
    } catch (error: any) {
      console.error('Error creating annotation:', error);
      res.status(500).json({
        success: false,
        message: error instanceof Error ? (error.message || 'Failed to create annotation') : 'Unknown error',
        error: process.env.NODE_ENV === 'development' ? error.stack : undefined
      });
    }
  };

  /**
   * Get all annotations with filters and pagination
   * GET /api/v1/annotations
   */
  getAnnotations = async (req: Request, res: Response): Promise<void> => {
    try {
      const {
        document_id,
        review_task_id,
        created_by,
        annotation_type,
        severity,
        status,
        page_number,
        created_after,
        created_before,
        resolved_by,
        resolved_after,
        resolved_before,
        page = '1',
        limit = '20',
        sort_by = 'created_at',
        sort_order = 'DESC'
      } = req.query;

      const filters: AnnotationSearchFilters = {};

      // Build filters
      if (document_id) filters.document_id = document_id as string;
      if (review_task_id) filters.review_task_id = review_task_id as string;
      if (created_by) filters.created_by = created_by as string;
      if (annotation_type) filters.annotation_type = annotation_type as AnnotationType;
      if (severity) filters.severity = severity as AnnotationSeverity;
      if (status) filters.status = status as AnnotationStatus;
      if (page_number) filters.page_number = parseInt(page_number as string);
      if (created_after) filters.created_after = new Date(created_after as string);
      if (created_before) filters.created_before = new Date(created_before as string);
      if (resolved_by) filters.resolved_by = resolved_by as string;
      if (resolved_after) filters.resolved_after = new Date(resolved_after as string);
      if (resolved_before) filters.resolved_before = new Date(resolved_before as string);

      const pageNum = parseInt(page as string) || 1;
      const limitNum = parseInt(limit as string) || 20;
      const sortOrder = (sort_order as string).toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

      const result = await this.annotationService.getAnnotations(
        filters,
        pageNum,
        limitNum,
        sort_by as any,
        sortOrder
      );

      res.json({
        success: true,
        message: 'Annotations retrieved successfully',
        data: result
      });
    } catch (error: any) {
      console.error('Error getting annotations:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve annotations',
        error: process.env.NODE_ENV === 'development' ? error.stack : undefined
      });
    }
  };

  /**
   * Get annotation by ID
   * GET /api/v1/annotations/:id
   */
  getAnnotationById = async (req: Request, res: Response): Promise<void> => {
    try {
      const { id } = req.params;

      const annotation = await this.annotationService.getAnnotationById(id);

      if (!annotation) {
        res.status(404).json({
          success: false,
          message: 'Annotation not found'
        });
        return;
      }

      res.json({
        success: true,
        message: 'Annotation retrieved successfully',
        data: annotation
      });
    } catch (error: any) {
      console.error('Error getting annotation by ID:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve annotation',
        error: process.env.NODE_ENV === 'development' ? error.stack : undefined
      });
    }
  };

  /**
   * Update annotation
   * PUT /api/v1/annotations/:id
   */
  updateAnnotation = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const { id } = req.params;
      const userId = req.user?.id;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: 'User not authenticated'
        });
        return;
      }

      const updateData: UpdateAnnotationDto = req.body;

      // Validate annotation type if provided
      if (updateData.annotation_type) {
        const validTypes: AnnotationType[] = ['required', 'suggestion', 'question', 'resolved', 'info'];
        if (!validTypes.includes(updateData.annotation_type)) {
          res.status(400).json({
            success: false,
            message: 'Invalid annotation type'
          });
          return;
        }
      }

      // Validate severity if provided
      if (updateData.severity) {
        const validSeverities: AnnotationSeverity[] = ['low', 'medium', 'high', 'critical'];
        if (!validSeverities.includes(updateData.severity)) {
          res.status(400).json({
            success: false,
            message: 'Invalid severity level'
          });
          return;
        }
      }

      const annotation = await this.annotationService.updateAnnotation(id, updateData, userId);

      res.json({
        success: true,
        message: 'Annotation updated successfully',
        data: annotation
      });
    } catch (error: any) {
      console.error('Error updating annotation:', error);
      
      if (error instanceof Error && error.message === 'Annotation not found') {
        res.status(404).json({
          success: false,
          message: error.message
        });
        return;
      }

      res.status(500).json({
        success: false,
        message: 'Failed to update annotation',
        error: process.env.NODE_ENV === 'development' ? error.stack : undefined
      });
    }
  };

  /**
   * Resolve annotation
   * POST /api/v1/annotations/:id/resolve
   */
  resolveAnnotation = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const { id } = req.params;
      const userId = req.user?.id;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: 'User not authenticated'
        });
        return;
      }

      const resolveData: ResolveAnnotationDto = req.body;

      const annotation = await this.annotationService.resolveAnnotation(id, resolveData, userId);

      res.json({
        success: true,
        message: 'Annotation resolved successfully',
        data: annotation
      });
    } catch (error: any) {
      console.error('Error resolving annotation:', error);
      
      if (error instanceof Error && error.message === 'Annotation not found') {
        res.status(404).json({
          success: false,
          message: error.message
        });
        return;
      }

      if (error instanceof Error && error.message === 'Annotation is already resolved') {
        res.status(400).json({
          success: false,
          message: error.message
        });
        return;
      }

      res.status(500).json({
        success: false,
        message: 'Failed to resolve annotation',
        error: process.env.NODE_ENV === 'development' ? error.stack : undefined
      });
    }
  };

  /**
   * Delete annotation
   * DELETE /api/v1/annotations/:id
   */
  deleteAnnotation = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const { id } = req.params;
      const userId = req.user?.id;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: 'User not authenticated'
        });
        return;
      }

      await this.annotationService.deleteAnnotation(id, userId);

      res.json({
        success: true,
        message: 'Annotation deleted successfully'
      });
    } catch (error: any) {
      console.error('Error deleting annotation:', error);
      
      if (error instanceof Error && error.message === 'Annotation not found') {
        res.status(404).json({
          success: false,
          message: error.message
        });
        return;
      }

      res.status(500).json({
        success: false,
        message: 'Failed to delete annotation',
        error: process.env.NODE_ENV === 'development' ? error.stack : undefined
      });
    }
  };

  /**
   * Get annotations by document ID
   * GET /api/v1/annotations/document/:documentId
   */
  getAnnotationsByDocument = async (req: Request, res: Response): Promise<void> => {
    try {
      const { documentId } = req.params;
      const { status } = req.query;

      const annotations = await this.annotationService.getAnnotationsByDocument(
        documentId,
        status as AnnotationStatus
      );

      res.json({
        success: true,
        message: 'Document annotations retrieved successfully',
        data: annotations
      });
    } catch (error: any) {
      console.error('Error getting annotations by document:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve document annotations',
        error: process.env.NODE_ENV === 'development' ? error.stack : undefined
      });
    }
  };

  /**
   * Get annotation statistics
   * GET /api/v1/annotations/statistics
   */
  getAnnotationStatistics = async (req: Request, res: Response): Promise<void> => {
    try {
      const { document_id, created_after, created_before } = req.query;

      const filters: AnnotationSearchFilters = {};
      if (document_id) filters.document_id = document_id as string;
      if (created_after) filters.created_after = new Date(created_after as string);
      if (created_before) filters.created_before = new Date(created_before as string);

      const statistics = await this.annotationService.getAnnotationStatistics(filters);

      res.json({
        success: true,
        message: 'Annotation statistics retrieved successfully',
        data: statistics
      });
    } catch (error: any) {
      console.error('Error getting annotation statistics:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve annotation statistics',
        error: process.env.NODE_ENV === 'development' ? error.stack : undefined
      });
    }
  };

  /**
   * Bulk resolve annotations
   * POST /api/v1/annotations/bulk-resolve
   */
  bulkResolveAnnotations = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({
          success: false,
          message: 'User not authenticated'
        });
        return;
      }

      const { annotation_ids, resolution_comment } = req.body;

      if (!annotation_ids || !Array.isArray(annotation_ids) || annotation_ids.length === 0) {
        res.status(400).json({
          success: false,
          message: 'annotation_ids must be a non-empty array'
        });
        return;
      }

      if (!resolution_comment) {
        res.status(400).json({
          success: false,
          message: 'resolution_comment is required'
        });
        return;
      }

      const resolvedCount = await this.annotationService.bulkResolveAnnotations(
        annotation_ids,
        resolution_comment,
        userId
      );

      res.json({
        success: true,
        message: `Successfully resolved ${resolvedCount} annotations`,
        data: {
          resolved_count: resolvedCount
        }
      });
    } catch (error: any) {
      console.error('Error bulk resolving annotations:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to bulk resolve annotations',
        error: process.env.NODE_ENV === 'development' ? error.stack : undefined
      });
    }
  };

  /**
   * Get annotation templates
   * GET /api/v1/annotations/templates
   */
  getAnnotationTemplates = async (req: Request, res: Response): Promise<void> => {
    try {
      const templates = this.annotationService.getAnnotationTemplates();

      res.json({
        success: true,
        message: 'Annotation templates retrieved successfully',
        data: templates
      });
    } catch (error: any) {
      console.error('Error getting annotation templates:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve annotation templates',
        error: process.env.NODE_ENV === 'development' ? error.stack : undefined
      });
    }
  };
}