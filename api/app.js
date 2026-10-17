import express, { json } from 'express';
import cors from 'cors';
import 'dotenv/config';

import { AppDataSource } from './config/data-source.js';
import { conectarRedis } from './config/redis.js';

import { usersRouter } from './router/usersRouter.js';
import { indexRouter } from './router/indexRouter.js';
import { authRouter } from './router/authRouter.js';
import { productRouter } from './router/productRouter.js';
import { stockRouter } from './router/stockRouter.js'
import { rotaIntegridade } from './router/healthRouter.js';

const app = express();

const origensPermitidas = new Set(
  (process.env.ORIGENS_PERMITIDAS_CORS || 'http://localhost:5173,http://localhost:8080')
    .split(',')
    .map((origem) => origem.trim())
    .filter(Boolean),
);

app.use(cors({
  origin(origem, retorno) {
    // Health checks e requisições entre servidores não enviam o cabeçalho Origin.
    if (!origem || origensPermitidas.has(origem)) {
      return retorno(null, true);
    }

    const erro = new Error('Origem não permitida pelo CORS');
    erro.code = 'ORIGEM_NAO_PERMITIDA_PELO_CORS';
    return retorno(erro);
  },
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  maxAge: 86400,
}));

app.use(json());

const PORT = process.env.PORT || 3000;

app.use('/', indexRouter);
app.use('/health', rotaIntegridade);
app.use('/auth', authRouter);
app.use('/users', usersRouter);
app.use('/products', productRouter);
app.use('/products', stockRouter);

app.use((err, req, res, next) => {
  if (err?.code === 'ORIGEM_NAO_PERMITIDA_PELO_CORS') {
    return res.status(403).json({ error: 'Origem não permitida pelo CORS' });
  }

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }

  next(err);
});

async function iniciarServidor() {
  try {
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

iniciarServidor();
