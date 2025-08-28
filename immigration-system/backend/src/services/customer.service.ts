import { Repository, DataSource } from 'typeorm';
import { CustomerProfile } from '../models/CustomerProfile';
import { User } from '../models/User';

export interface CreateCustomerProfileDto {
  user_id: string;
  first_name: string;
  last_name: string;
  chinese_name?: string;
  phone: string;
  wechat?: string;
  date_of_birth: Date;
  passport_number?: string;
  current_address?: string;
  preferred_language?: 'zh-CN' | 'zh-TW' | 'en' | 'fr';
  source_channel?: string;
}

export interface UpdateCustomerProfileDto {
  first_name?: string;
  last_name?: string;
  chinese_name?: string;
  phone?: string;
  wechat?: string;
  date_of_birth?: Date;
  passport_number?: string;
  current_address?: string;
  preferred_language?: 'zh-CN' | 'zh-TW' | 'en' | 'fr';
  source_channel?: string;
}

export interface CustomerSearchFilters {
  search?: string;
  preferred_language?: string;
  source_channel?: string;
  page?: number;
  limit?: number;
}

export class CustomerService {
  private customerRepository: Repository<CustomerProfile>;
  private userRepository: Repository<User>;

  constructor(dataSource: DataSource) {
    this.customerRepository = dataSource.getRepository(CustomerProfile);
    this.userRepository = dataSource.getRepository(User);
  }

  async createCustomerProfile(data: CreateCustomerProfileDto): Promise<CustomerProfile> {
    const user = await this.userRepository.findOne({ where: { id: data.user_id } });
    if (!user) {
      throw new Error('User not found');
    }

    const existingProfile = await this.customerRepository.findOne({ 
      where: { user_id: data.user_id } 
    });
    if (existingProfile) {
      throw new Error('Customer profile already exists for this user');
    }

    const customerProfile = this.customerRepository.create(data);
    return await this.customerRepository.save(customerProfile);
  }

  async getCustomerProfile(userId: string): Promise<CustomerProfile | null> {
    return await this.customerRepository.findOne({
      where: { user_id: userId },
      relations: ['user']
    });
  }

  async getCustomerProfileById(id: string): Promise<CustomerProfile | null> {
    return await this.customerRepository.findOne({
      where: { id },
      relations: ['user']
    });
  }

  async updateCustomerProfile(userId: string, data: UpdateCustomerProfileDto): Promise<CustomerProfile> {
    const profile = await this.getCustomerProfile(userId);
    if (!profile) {
      throw new Error('Customer profile not found');
    }

    Object.assign(profile, data);
    return await this.customerRepository.save(profile);
  }

  async searchCustomers(filters: CustomerSearchFilters): Promise<{
    customers: CustomerProfile[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const page = filters.page || 1;
    const limit = Math.min(filters.limit || 20, 100);
    const skip = (page - 1) * limit;

    const queryBuilder = this.customerRepository
      .createQueryBuilder('customer')
      .leftJoinAndSelect('customer.user', 'user')
      .orderBy('customer.created_at', 'DESC');

    if (filters.search) {
      queryBuilder.andWhere(
        '(customer.first_name ILIKE :search OR customer.last_name ILIKE :search OR customer.chinese_name ILIKE :search OR user.email ILIKE :search OR customer.phone ILIKE :search)',
        { search: `%${filters.search}%` }
      );
    }

    if (filters.preferred_language) {
      queryBuilder.andWhere('customer.preferred_language = :language', {
        language: filters.preferred_language
      });
    }

    if (filters.source_channel) {
      queryBuilder.andWhere('customer.source_channel = :channel', {
        channel: filters.source_channel
      });
    }

    const [customers, total] = await queryBuilder
      .skip(skip)
      .take(limit)
      .getManyAndCount();

    return {
      customers,
      total,
      page,
      totalPages: Math.ceil(total / limit)
    };
  }

  async deleteCustomerProfile(userId: string): Promise<void> {
    const profile = await this.getCustomerProfile(userId);
    if (!profile) {
      throw new Error('Customer profile not found');
    }

    await this.customerRepository.remove(profile);
  }

  /**
   * 搜索客户建议（用于自动完成）
   */
  async searchCustomerSuggestions(query: string): Promise<Array<{ id: string; name: string; email: string }>> {
    const queryBuilder = this.customerRepository
      .createQueryBuilder('customer')
      .leftJoinAndSelect('customer.user', 'user')
      .where('user.role = :role', { role: 'customer' })
      .andWhere('user.status = :status', { status: 'active' })
      .andWhere(
        '(customer.first_name ILIKE :query OR customer.last_name ILIKE :query OR customer.chinese_name ILIKE :query OR user.email ILIKE :query)',
        { query: `%${query}%` }
      )
      .limit(10)
      .orderBy('customer.first_name', 'ASC');

    const profiles = await queryBuilder.getMany();
    
    return profiles.map(profile => ({
      id: profile.user.id,
      name: `${profile.first_name} ${profile.last_name}`.trim() || profile.chinese_name || profile.user.email,
      email: profile.user.email
    }));
  }

  async getCustomerStatistics(): Promise<{
    totalCustomers: number;
    activeCustomers: number;
    languageDistribution: Record<string, number>;
    sourceChannelDistribution: Record<string, number>;
  }> {
    const totalCustomers = await this.customerRepository.count();
    
    const activeCustomers = await this.customerRepository
      .createQueryBuilder('customer')
      .leftJoin('customer.user', 'user')
      .where('user.status = :status', { status: 'active' })
      .getCount();

    const languageStats = await this.customerRepository
      .createQueryBuilder('customer')
      .select('customer.preferred_language', 'language')
      .addSelect('COUNT(*)', 'count')
      .groupBy('customer.preferred_language')
      .getRawMany();

    const sourceStats = await this.customerRepository
      .createQueryBuilder('customer')
      .select('customer.source_channel', 'channel')
      .addSelect('COUNT(*)', 'count')
      .where('customer.source_channel IS NOT NULL')
      .groupBy('customer.source_channel')
      .getRawMany();

    const languageDistribution: Record<string, number> = {};
    languageStats.forEach(stat => {
      languageDistribution[stat.language] = parseInt(stat.count);
    });

    const sourceChannelDistribution: Record<string, number> = {};
    sourceStats.forEach(stat => {
      sourceChannelDistribution[stat.channel] = parseInt(stat.count);
    });

    return {
      totalCustomers,
      activeCustomers,
      languageDistribution,
      sourceChannelDistribution
    };
  }
}