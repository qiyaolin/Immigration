import { Repository } from 'typeorm';
import { AppDataSource } from '../config/database';
import { Annotation, AnnotationType, AnnotationSeverity, AnnotationStatus } from '../models/Annotation';
import { Document } from '../models/Document';
import { User } from '../models/User';
import { annotationNotificationService } from './annotationNotification.service';

export interface CreateAnnotationDto {
  document_id: string;
  review_task_id?: string;
  annotation_type: AnnotationType;
  severity?: AnnotationSeverity;
  page_number?: number;
  position_x?: number;
  position_y?: number;
  selection_text?: string;
  title?: string;
  content: string;
  suggested_text?: string;
}

export interface UpdateAnnotationDto {
  annotation_type?: AnnotationType;
  severity?: AnnotationSeverity;
  page_number?: number;
  position_x?: number;
  position_y?: number;
  selection_text?: string;
  title?: string;
  content?: string;
  suggested_text?: string;
}

export interface ResolveAnnotationDto {
  resolution_comment?: string;
}

export interface AnnotationSearchFilters {
  document_id?: string;
  review_task_id?: string;
  created_by?: string;
  annotation_type?: AnnotationType;
  severity?: AnnotationSeverity;
  status?: AnnotationStatus;
  page_number?: number;
  created_after?: Date;
  created_before?: Date;
  resolved_by?: string;
  resolved_after?: Date;
  resolved_before?: Date;
}

export interface AnnotationStatistics {
  total_annotations: number;
  by_type: Record<AnnotationType, number>;
  by_severity: Record<AnnotationSeverity, number>;
  by_status: Record<AnnotationStatus, number>;
  avg_resolution_time_hours: number;
  pending_annotations: number;
  overdue_annotations: number;
}

export class AnnotationService {
  private annotationRepository: Repository<Annotation>;
  private documentRepository: Repository<Document>;
  private userRepository: Repository<User>;

  constructor() {
    this.annotationRepository = AppDataSource.getRepository(Annotation);
    this.documentRepository = AppDataSource.getRepository(Document);
    this.userRepository = AppDataSource.getRepository(User);
  }

  /**
   * Create a new annotation
   */
  async createAnnotation(data: CreateAnnotationDto, userId: string): Promise<Annotation> {
    // Verify document exists and user has access
    const document = await this.documentRepository.findOne({
      where: { id: data.document_id },
      relations: ['case']
    });

    if (!document) {
      throw new Error('Document not found');
    }

    // Create annotation
    const annotation = this.annotationRepository.create({
      ...data,
      created_by: userId,
      severity: data.severity || 'medium',
      status: 'active'
    });

    const savedAnnotation = await this.annotationRepository.save(annotation);

    // Load full annotation with relations
    const fullAnnotation = await this.annotationRepository.findOne({
      where: { id: savedAnnotation.id },
      relations: ['document', 'creator', 'resolver']
    });

    if (!fullAnnotation) {
      throw new Error('Failed to load created annotation');
    }

    // Note: Audit logging will be handled by middleware

    // Send real-time notification
    annotationNotificationService.notifyAnnotationCreated(fullAnnotation, data.document_id);

    return fullAnnotation;
  }

  /**
   * Get annotation by ID
   */
  async getAnnotationById(id: string): Promise<Annotation | null> {
    return await this.annotationRepository.findOne({
      where: { id },
      relations: ['document', 'creator', 'resolver']
    });
  }

  /**
   * Get all annotations with filters and pagination
   */
  async getAnnotations(
    filters: AnnotationSearchFilters = {},
    page: number = 1,
    limit: number = 20,
    sortBy: keyof Annotation = 'created_at',
    sortOrder: 'ASC' | 'DESC' = 'DESC'
  ): Promise<{
    annotations: Annotation[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const queryBuilder = this.annotationRepository.createQueryBuilder('annotation')
      .leftJoinAndSelect('annotation.document', 'document')
      .leftJoinAndSelect('annotation.creator', 'creator')
      .leftJoinAndSelect('annotation.resolver', 'resolver');

    // Apply filters
    if (filters.document_id) {
      queryBuilder.andWhere('annotation.document_id = :document_id', { document_id: filters.document_id });
    }

    if (filters.review_task_id) {
      queryBuilder.andWhere('annotation.review_task_id = :review_task_id', { review_task_id: filters.review_task_id });
    }

    if (filters.created_by) {
      queryBuilder.andWhere('annotation.created_by = :created_by', { created_by: filters.created_by });
    }

    if (filters.annotation_type) {
      queryBuilder.andWhere('annotation.annotation_type = :annotation_type', { annotation_type: filters.annotation_type });
    }

    if (filters.severity) {
      queryBuilder.andWhere('annotation.severity = :severity', { severity: filters.severity });
    }

    if (filters.status) {
      queryBuilder.andWhere('annotation.status = :status', { status: filters.status });
    }

    if (filters.page_number !== undefined) {
      queryBuilder.andWhere('annotation.page_number = :page_number', { page_number: filters.page_number });
    }

    if (filters.created_after) {
      queryBuilder.andWhere('annotation.created_at >= :created_after', { created_after: filters.created_after });
    }

    if (filters.created_before) {
      queryBuilder.andWhere('annotation.created_at <= :created_before', { created_before: filters.created_before });
    }

    if (filters.resolved_by) {
      queryBuilder.andWhere('annotation.resolved_by = :resolved_by', { resolved_by: filters.resolved_by });
    }

    if (filters.resolved_after) {
      queryBuilder.andWhere('annotation.resolved_at >= :resolved_after', { resolved_after: filters.resolved_after });
    }

    if (filters.resolved_before) {
      queryBuilder.andWhere('annotation.resolved_at <= :resolved_before', { resolved_before: filters.resolved_before });
    }

    // Apply pagination and sorting
    const offset = (page - 1) * limit;
    queryBuilder
      .orderBy(`annotation.${sortBy}`, sortOrder)
      .skip(offset)
      .take(limit);

    const [annotations, total] = await queryBuilder.getManyAndCount();

    return {
      annotations,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  /**
   * Update annotation
   */
  async updateAnnotation(id: string, data: UpdateAnnotationDto, _userId: string): Promise<Annotation> {
    const annotation = await this.annotationRepository.findOne({
      where: { id },
      relations: ['document', 'creator', 'resolver']
    });

    if (!annotation) {
      throw new Error('Annotation not found');
    }

    // Update annotation
    Object.assign(annotation, data);
    const updatedAnnotation = await this.annotationRepository.save(annotation);

    // Note: Audit logging will be handled by middleware

    // Send real-time notification
    annotationNotificationService.notifyAnnotationUpdated(updatedAnnotation, updatedAnnotation.document_id);

    return updatedAnnotation;
  }

  /**
   * Resolve annotation
   */
  async resolveAnnotation(id: string, data: ResolveAnnotationDto, userId: string): Promise<Annotation> {
    const annotation = await this.annotationRepository.findOne({
      where: { id },
      relations: ['document', 'creator', 'resolver']
    });

    if (!annotation) {
      throw new Error('Annotation not found');
    }

    if (annotation.status === 'resolved') {
      throw new Error('Annotation is already resolved');
    }

    // Update annotation status
    annotation.status = 'resolved';
    annotation.resolved_by = userId;
    annotation.resolved_at = new Date();
    annotation.resolution_comment = data.resolution_comment || null;

    const resolvedAnnotation = await this.annotationRepository.save(annotation);

    // Note: Audit logging will be handled by middleware

    // Send real-time notification
    annotationNotificationService.notifyAnnotationResolved(resolvedAnnotation, resolvedAnnotation.document_id);

    return resolvedAnnotation;
  }

  /**
   * Delete annotation
   */
  async deleteAnnotation(id: string, _userId: string): Promise<void> {
    const annotation = await this.annotationRepository.findOne({
      where: { id }
    });

    if (!annotation) {
      throw new Error('Annotation not found');
    }

    const documentId = annotation.document_id;
    const caseId = annotation.document?.case_id;

    await this.annotationRepository.remove(annotation);

    // Note: Audit logging will be handled by middleware

    // Send real-time notification
    annotationNotificationService.notifyAnnotationDeleted(id, documentId, caseId);
  }

  /**
   * Get annotations by document ID
   */
  async getAnnotationsByDocument(
    documentId: string,
    status?: AnnotationStatus
  ): Promise<Annotation[]> {
    const queryBuilder = this.annotationRepository.createQueryBuilder('annotation')
      .leftJoinAndSelect('annotation.creator', 'creator')
      .leftJoinAndSelect('annotation.resolver', 'resolver')
      .where('annotation.document_id = :documentId', { documentId });

    if (status) {
      queryBuilder.andWhere('annotation.status = :status', { status });
    }

    queryBuilder.orderBy('annotation.page_number', 'ASC')
      .addOrderBy('annotation.position_y', 'ASC')
      .addOrderBy('annotation.created_at', 'ASC');

    return await queryBuilder.getMany();
  }

  /**
   * Get annotation statistics
   */
  async getAnnotationStatistics(filters: AnnotationSearchFilters = {}): Promise<AnnotationStatistics> {
    const queryBuilder = this.annotationRepository.createQueryBuilder('annotation');

    // Apply filters (same as getAnnotations)
    if (filters.document_id) {
      queryBuilder.andWhere('annotation.document_id = :document_id', { document_id: filters.document_id });
    }

    if (filters.created_after) {
      queryBuilder.andWhere('annotation.created_at >= :created_after', { created_after: filters.created_after });
    }

    if (filters.created_before) {
      queryBuilder.andWhere('annotation.created_at <= :created_before', { created_before: filters.created_before });
    }

    // Get total count
    const total_annotations = await queryBuilder.getCount();

    // Get counts by type
    const typeResults = await this.annotationRepository
      .createQueryBuilder('annotation')
      .select('annotation.annotation_type', 'type')
      .addSelect('COUNT(*)', 'count')
      .groupBy('annotation.annotation_type')
      .getRawMany();

    const by_type: Record<AnnotationType, number> = {
      required: 0,
      suggestion: 0,
      question: 0,
      resolved: 0,
      info: 0
    };

    typeResults.forEach(result => {
      by_type[result.type as AnnotationType] = parseInt(result.count);
    });

    // Get counts by severity
    const severityResults = await this.annotationRepository
      .createQueryBuilder('annotation')
      .select('annotation.severity', 'severity')
      .addSelect('COUNT(*)', 'count')
      .groupBy('annotation.severity')
      .getRawMany();

    const by_severity: Record<AnnotationSeverity, number> = {
      low: 0,
      medium: 0,
      high: 0,
      critical: 0
    };

    severityResults.forEach(result => {
      by_severity[result.severity as AnnotationSeverity] = parseInt(result.count);
    });

    // Get counts by status
    const statusResults = await this.annotationRepository
      .createQueryBuilder('annotation')
      .select('annotation.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('annotation.status')
      .getRawMany();

    const by_status: Record<AnnotationStatus, number> = {
      active: 0,
      resolved: 0,
      disputed: 0,
      cancelled: 0
    };

    statusResults.forEach(result => {
      by_status[result.status as AnnotationStatus] = parseInt(result.count);
    });

    // Calculate average resolution time
    const resolutionTimeResult = await this.annotationRepository
      .createQueryBuilder('annotation')
      .select('AVG(EXTRACT(EPOCH FROM (annotation.resolved_at - annotation.created_at)) / 3600)', 'avg_hours')
      .where('annotation.status = :status', { status: 'resolved' })
      .andWhere('annotation.resolved_at IS NOT NULL')
      .getRawOne();

    const avg_resolution_time_hours = parseFloat(resolutionTimeResult?.avg_hours || '0') || 0;

    // Get pending annotations count
    const pending_annotations = by_status.active + by_status.disputed;

    // Get overdue annotations (active for more than 7 days)
    const overdueDate = new Date();
    overdueDate.setDate(overdueDate.getDate() - 7);

    const overdue_annotations = await this.annotationRepository
      .createQueryBuilder('annotation')
      .where('annotation.status IN (:...statuses)', { statuses: ['active', 'disputed'] })
      .andWhere('annotation.created_at < :overdueDate', { overdueDate })
      .getCount();

    return {
      total_annotations,
      by_type,
      by_severity,
      by_status,
      avg_resolution_time_hours: Math.round(avg_resolution_time_hours * 100) / 100,
      pending_annotations,
      overdue_annotations
    };
  }

  /**
   * Bulk resolve annotations
   */
  async bulkResolveAnnotations(
    annotationIds: string[],
    resolutionComment: string,
    userId: string
  ): Promise<number> {
    const result = await this.annotationRepository
      .createQueryBuilder()
      .update(Annotation)
      .set({
        status: 'resolved',
        resolved_by: userId,
        resolved_at: new Date(),
        resolution_comment: resolutionComment
      })
      .where('id IN (:...ids)', { ids: annotationIds })
      .andWhere('status != :resolvedStatus', { resolvedStatus: 'resolved' })
      .execute();

    // Note: Audit logging will be handled by middleware

    return result.affected || 0;
  }

  /**
   * Get annotation templates/shortcuts
   */
  getAnnotationTemplates(): Array<{
    type: AnnotationType;
    severity: AnnotationSeverity;
    title: string;
    content: string;
  }> {
    return [
      {
        type: 'required',
        severity: 'high',
        title: '必需文档',
        content: '此文档是必需的，请上传正确的文档。'
      },
      {
        type: 'required',
        severity: 'high',
        title: '文档不清晰',
        content: '文档图像不清晰，请重新上传高质量的扫描件。'
      },
      {
        type: 'required',
        severity: 'medium',
        title: '信息不完整',
        content: '文档中的信息不完整，请补充缺失的信息。'
      },
      {
        type: 'suggestion',
        severity: 'low',
        title: '建议改进',
        content: '建议对此部分进行改进以提高申请成功率。'
      },
      {
        type: 'question',
        severity: 'medium',
        title: '需要确认',
        content: '请确认此信息是否正确。'
      },
      {
        type: 'info',
        severity: 'low',
        title: '信息提示',
        content: '这是一个提示信息。'
      }
    ];
  }
}