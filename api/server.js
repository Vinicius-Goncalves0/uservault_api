import 'dotenv/config';

import { AppDataSource } from './config/data-source.js';
import { conectarRedis } from './config/redis.js';
import { createApp } from './app.js';

const PORT = process.env.PORT || 3000;
const app = createApp();

AppDataSource.initialize()
  .then(async () => {
    console.log("Connected on PostgreSQL Supabase successfully!");
    await conectarRedis();

    app.listen(PORT, () => {
      console.log(`Server is running on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error("Error during Data Source initialization:", err);
  });
