import { DataSource } from 'typeorm';
import 'dotenv/config';

import { userEntity } from '../model/userEntity.js';
import { messageEntity } from '../model/messageEntity.js';
import { productEntity } from '../model/productEntity.js';

const AppDataSource = new DataSource({
  type: "postgres",
  url: process.env.DATABASE_URL,
  ssl: { 
    rejectUnauthorized: false
  },
  synchronize: false,
  logging: true,
  entities: [userEntity, productEntity, messageEntity],
});

export { AppDataSource };