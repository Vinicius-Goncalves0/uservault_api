import express, { json } from 'express';
import 'dotenv/config';

import { AppDataSource } from './config/data-source.js';

import { usersRouter } from './router/usersRouter.js';
import { indexRouter } from './router/indexRouter.js';
import { authRouter } from './router/authRouter.js';
import { productRouter } from './router/productRouter.js';
import { stockRouter } from './router/stockRouter.js'
import { messageRouter } from './router/messageRouter.js';

const app = express();
app.use(json());

const PORT = process.env.PORT || 3000;

AppDataSource.initialize()
  .then(() => {
    console.log("Connected on PostgreSQL Supabase successfully!");

    app.listen(PORT, () => {
      console.log(`Server is running on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error("Error during Data Source initialization:", err);
  });

app.use('/', indexRouter);
app.use('/auth', authRouter);
app.use('/users', usersRouter);
app.use('/products', productRouter);
app.use('/products', stockRouter);
app.use('/messages', messageRouter);

app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }

  next(err);
});