import { Request, Response } from 'express';
import * as bcrypt from 'bcryptjs';
import * as jwt from 'jsonwebtoken';
import { SignOptions } from 'jsonwebtoken';
import { AppDataSource } from '../config/database';
import { User } from '../models/User';
import { getCurrentConfig } from '../config/env';
import { TypeSafeRepositoryHelper } from '../utils/typeSafeMockFactory';
import { EnumConverter } from '../types/enums';

export class AuthController {
  async login(req: Request, res: Response) {
    try {
      const { email, password } = req.body;
      
      const userRepository = TypeSafeRepositoryHelper.getUserRepository();
      const user = await userRepository.findOne({ where: { email } });
      
      if (!user) {
        return res.status(401).json({ message: 'Invalid credentials' });
      }
      
      const isValidPassword = await bcrypt.compare(password, user.password_hash);
      if (!isValidPassword) {
        return res.status(401).json({ message: 'Invalid credentials' });
      }
      
      const config = getCurrentConfig();
      const token = jwt.sign(
        { id: user.id, email: user.email, role: user.role },
        config.jwt.secret,
        { expiresIn: config.jwt.expiresIn } as SignOptions
      );
      
      res.json({
        token,
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
          status: user.status
        }
      });
    } catch (error) {
      console.error('Login error:', error);
      res.status(500).json({ message: 'Server error' });
    }
  }

  async register(req: Request, res: Response) {
    try {
      const { email, password, role = 'customer' } = req.body;
      
      const userRepository = TypeSafeRepositoryHelper.getUserRepository();
      const existingUser = await userRepository.findOne({ where: { email } });
      
      if (existingUser) {
        return res.status(400).json({ message: 'User already exists' });
      }
      
      const password_hash = await bcrypt.hash(password, 10);
      
      const user = userRepository.create({
        email,
        password_hash,
        role: EnumConverter.convertUserRole(role),
        status: EnumConverter.convertUserStatus('pending')
      });
      
      await userRepository.save(user);
      
      res.status(201).json({
        message: 'User created successfully',
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
          status: user.status
        }
      });
    } catch (error) {
      console.error('Registration error:', error);
      res.status(500).json({ message: 'Server error' });
    }
  }

  async validateToken(req: Request, res: Response) {
    try {
      const authHeader = req.headers['authorization'];
      const token = authHeader && authHeader.split(' ')[1];

      if (!token) {
        return res.status(401).json({ message: 'No token provided' });
      }

      const config = getCurrentConfig();
      const decoded = jwt.verify(token, config.jwt.secret) as any;
      
      const userRepository = TypeSafeRepositoryHelper.getUserRepository();
      const user = await userRepository.findOne({ where: { id: decoded.id } });

      if (!user) {
        return res.status(401).json({ message: 'User not found' });
      }

      res.json({
        valid: true,
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
          status: user.status
        }
      });
    } catch (error) {
      res.status(401).json({ message: 'Invalid token' });
    }
  }
}