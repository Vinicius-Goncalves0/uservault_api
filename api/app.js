import express, { json } from 'express';
import 'dotenv/config';

import { usersRouter } from './router/usersRouter.js';
import { indexRouter } from './router/indexRouter.js';
import { authRouter } from './router/authRouter.js';
import { productRouter } from './router/productRouter.js';
import { stockRouter } from './router/stockRouter.js';
import { messageRouter } from './router/messageRouter.js';
import { orderRouter } from './router/orderRouter.js';

export function createApp() {
  const app = express();
  app.use(json());

  app.use('/', indexRouter);
  app.use('/auth', authRouter);
  app.use('/users', usersRouter);
  app.use('/products', productRouter);
  app.use('/products', stockRouter);
  app.use('/messages', messageRouter);
  app.use('/orders', orderRouter);

  app.use((err, req, res, next) => {
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      return res.status(400).json({ error: 'Invalid JSON body' });
    }

    next(err);
  });

  return app;
}
