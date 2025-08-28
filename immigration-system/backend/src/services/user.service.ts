import { AppDataSource } from '../config/database';
import { User, UserRole, UserStatus } from '../models/User';
import { CustomerProfile } from '../models/CustomerProfile';
import * as bcrypt from 'bcryptjs';

export interface CreateUserDto {
  email: string;
  password: string;
  role: UserRole;
  first_name?: string;
  last_name?: string;
  phone?: string;
}

export interface UpdateUserDto {
  email?: string;
  role?: UserRole;
  status?: UserStatus;
}

export interface UserFiltersDto {
  role?: UserRole;
  status?: UserStatus;
  email?: string;
}

export class UserService {
  private userRepository = AppDataSource.getRepository(User);
  private customerProfileRepository = AppDataSource.getRepository(CustomerProfile);

  async createUser(userData: CreateUserDto) {
    const password_hash = await bcrypt.hash(userData.password, 10);
    
    const user = this.userRepository.create({
      email: userData.email,
      password_hash,
      role: userData.role,
      status: 'pending'
    });
    
    await this.userRepository.save(user);
    
    if (userData.role === 'customer') {
      const customerProfile = this.customerProfileRepository.create({
        user_id: user.id,
        first_name: userData.first_name,
        last_name: userData.last_name,
        phone: userData.phone
      });
      
      await this.customerProfileRepository.save(customerProfile);
    }
    
    return user;
  }

  async getUserById(id: string) {
    return await this.userRepository.findOne({
      where: { id },
      relations: ['customerProfile']
    });
  }

  async updateUser(id: string, updateData: UpdateUserDto) {
    await this.userRepository.update(id, updateData);
    return await this.getUserById(id);
  }

  async deleteUser(id: string) {
    await this.userRepository.delete(id);
  }

  async getUsers(filters: UserFiltersDto = {}) {
    const queryBuilder = this.userRepository
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.customerProfile', 'customerProfile');

    if (filters.role) {
      queryBuilder.andWhere('user.role = :role', { role: filters.role });
    }

    if (filters.status) {
      queryBuilder.andWhere('user.status = :status', { status: filters.status });
    }

    if (filters.email) {
      queryBuilder.andWhere('user.email ILIKE :email', { email: `%${filters.email}%` });
    }

    return await queryBuilder
      .orderBy('user.created_at', 'DESC')
      .getMany();
  }

  async getUserByEmail(email: string) {
    return await this.userRepository.findOne({
      where: { email },
      relations: ['customerProfile']
    });
  }

  /**
   * 根据角色获取用户列表
   */
  async getUsersByRole(role: UserRole): Promise<User[]> {
    return await this.userRepository.find({
      where: { 
        role: role,
        status: 'active'
      },
      select: ['id', 'email'],
      relations: ['customerProfile'],
      order: { email: 'ASC' }
    });
  }
}