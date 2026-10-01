import { DataSource } from 'typeorm';
import 'dotenv/config';
import { UserEntity } from '../model/UserEntity.js';

const AppDataSource = new DataSource({
  type: "postgres",
  url: process.env.DATABASE_URL,
  ssl: { 
    rejectUnauthorized: false
  },
  synchronize: false,
  logging: true,
  entities: [UserEntity],
});

export { AppDataSource };