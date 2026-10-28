import { Router } from 'express';

import { AppDataSource } from '../config/data-source.js';
import { obterClienteRedis } from '../config/redis.js';

const rotaIntegridade = Router();

rotaIntegridade.get('/', async (req, res) => {
  let statusBanco = 'indisponivel';
  let statusRedis = 'indisponivel';

  try {
    await AppDataSource.query('SELECT 1');
    statusBanco = 'conectado';
  } catch (erro) {
    console.error('Erro na verificação do banco:', erro);
  }

  try {
    const respostaRedis = await obterClienteRedis().ping();

    if (respostaRedis !== 'PONG') {
      throw new Error('Resposta inesperada do Redis');
    }

    statusRedis = 'conectado';
  } catch (erro) {
    console.error('Erro na verificação do Redis:', erro);
  }

  const aplicacaoOperacional = statusBanco === 'conectado' && statusRedis === 'conectado';

  return res.status(aplicacaoOperacional ? 200 : 503).json({
    status: aplicacaoOperacional ? 'operacional' : 'indisponivel',
    servicos: {
      api: 'online',
      banco: statusBanco,
      redis: statusRedis,
    },
  });
});

export { rotaIntegridade };
