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
import { rotaIntegridade } from './router/healthRouter.js';

export function createApp() {
  const app = express();
  const PORT = process.env.PORT || 3000;

  app.use(json());

  // Middleware para injetar o ID da instância (veio da branch main)
  app.use((req, res, next) => {
    res.setHeader('X-Instance-ID', process.env.HOSTNAME || 'local');
    next();
  });

  // Registro de todas as rotas (unidas de ambas as branches)
  app.use('/', indexRouter);
  app.use('/health', rotaIntegridade);
  app.use('/auth', authRouter);
  app.use('/users', usersRouter);
  app.use('/products', productRouter);
  app.use('/products', stockRouter);
  app.use('/messages', messageRouter);
  app.use('/orders', orderRouter);

  // Tratamento de erros de JSON inválido
  app.use((err, req, res, next) => {
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      return res.status(400).json({ error: 'Invalid JSON body' });
    }

    next(err);
  });

  return app;
}

// Inicialização do servidor conectando ao PostgreSQL e Redis antes de escutar as portas
async function iniciarServidor() {
  try {
    const app = createApp();
    const PORT = process.env.PORT || 3000;

    await AppDataSource.initialize();
    console.log('Connected to PostgreSQL successfully!');

    await conectarRedis();
    console.log('Conectado ao Redis com sucesso!');

    app.listen(PORT, () => {
      console.log(`Server is running on port ${PORT}`);
    });
  } catch (err) {
    console.error('Error during application initialization:', err);
  }
}

// Only start the server if this file is run directly (not imported as a module)
if (import.meta.url === `file://${process.argv[1]}`) {
  iniciarServidor();
}