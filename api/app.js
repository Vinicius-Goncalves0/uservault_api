import express, { json } from 'express';
import 'dotenv/config';

import { AppDataSource } from './config/data-source.js';
import { conectarRedis } from './config/redis.js';

import { usersRouter } from './router/usersRouter.js';
import { indexRouter } from './router/indexRouter.js';
import { authRouter } from './router/authRouter.js';
import { productRouter } from './router/productRouter.js';
import { stockRouter } from './router/stockRouter.js';
import { messageRouter } from './router/messageRouter.js';
import { orderRouter } from './router/orderRouter.js';
import { cartRouter } from './router/cartRouter.js';
import { rotaIntegridade } from './router/healthRouter.js';
import { pathToFileURL } from 'node:url';

const PORT = process.env.PORT || 3000;

function createApp() {
  const app = express();

  app.use(json());

  app.use((req, res, next) => {
    res.setHeader('X-Instance-ID', process.env.HOSTNAME || 'local');
    next();
  });

  app.use('/', indexRouter);
  app.use('/health', rotaIntegridade);
  app.use('/auth', authRouter);
  app.use('/users', usersRouter);
  app.use('/products', productRouter);
  app.use('/products', stockRouter);
  app.use('/messages', messageRouter);
  app.use('/orders', orderRouter);
  app.use('/cart', cartRouter);

  app.use((err, req, res, next) => {
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      return res.status(400).json({ error: 'Invalid JSON body' });
    }

    next(err);
  });

  return app;
}

async function iniciarServidor() {
  try {
    await AppDataSource.initialize();
    console.log('Connected to PostgreSQL successfully!');

    await conectarRedis();
    console.log('Conectado ao Redis com sucesso!');

    createApp().listen(PORT, () => {
      console.log(`Server is running on port ${PORT}`);
    });
  } catch (err) {
    console.error('Error during application initialization:', err);
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  iniciarServidor();
}

export { createApp };