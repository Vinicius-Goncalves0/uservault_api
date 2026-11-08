import 'dotenv/config';

import { AppDataSource } from './config/data-source.js';
import { conectarRedis } from './config/redis.js';
import { createApp } from './app.js';

const PORT = process.env.PORT || 3000;
const app = createApp();

async function start() {
  try {
    await AppDataSource.initialize();
    await conectarRedis();
    console.log('Connected to PostgreSQL and Redis successfully!');

    app.listen(PORT, () => {
      console.log(`Server is running on port ${PORT}`);
    });
  } catch (err) {
    console.error('Error during application initialization:', err);
    process.exitCode = 1;
  }
}

start();
