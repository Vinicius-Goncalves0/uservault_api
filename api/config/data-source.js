import { DataSource } from 'typeorm';
import 'dotenv/config';

import { userEntity } from '../model/userEntity.js';
import { productEntity } from '../model/productEntity.js';
import { messageEntity } from '../model/messageEntity.js';
import { orderEntity } from '../model/orderEntity.js';
import { orderProductEntity } from '../model/orderProductEntity.js';

const AppDataSource = new DataSource({
  type: "postgres",
  url: process.env.DATABASE_URL,
  ssl: process.env.DB_SSL === 'false'
    ? false
    : { rejectUnauthorized: false },
  extra: {
    max: Number(process.env.LIMITE_CONEXOES_BANCO || 5),
  },
  synchronize: false,
  logging: true,
  entities: [userEntity, productEntity, messageEntity, orderEntity, orderProductEntity],
});

export { AppDataSource };