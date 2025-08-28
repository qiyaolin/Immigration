import { createClient } from 'redis';
import { getCurrentConfig } from './env';

const config = getCurrentConfig();

export const redisClient = createClient({
  socket: {
    host: config.redis.host,
    port: config.redis.port,
  },
  password: config.redis.password,
});

export const initializeRedis = async (): Promise<void> => {
  try {
    await redisClient.connect();
    console.log('Redis connection initialized successfully');
  } catch (error) {
    console.error('Error during Redis initialization:', error);
    throw error;
  }
};

redisClient.on('error', (error) => {
  console.error('Redis error:', error);
});

redisClient.on('connect', () => {
  console.log('Redis connected');
});

redisClient.on('disconnect', () => {
  console.log('Redis disconnected');
});