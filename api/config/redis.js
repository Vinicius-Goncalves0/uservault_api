import { createClient } from 'redis';

let clienteRedis;
let conectando = false;

// Variável global para mock (definida pelos testes antes de importar a app)
globalThis.__MOCK_REDIS__ = globalThis.__MOCK_REDIS__ || null;

export function configurarClienteRedis(cliente) {
  clienteRedis = cliente;
}

function obterClienteRedis() {
  if (globalThis.__MOCK_REDIS__) {
    return globalThis.__MOCK_REDIS__;
  }

  if (!clienteRedis) {
    clienteRedis = createClient({ url: process.env.URL_REDIS });
    clienteRedis.on('error', (erro) => {
      console.error('Erro no cliente Redis:', erro.message);
    });
  }

  return clienteRedis;
}

async function garantirConexaoRedis() {
  const cliente = obterClienteRedis();

  if (cliente.isOpen) {
    return;
  }

  // Se for mock, não precisa conectar
  if (globalThis.__MOCK_REDIS__) {
    return;
  }

  if (conectando) {
    while (conectando && !cliente.isOpen) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return;
  }

  conectando = true;
  try {
    await cliente.connect();
  } finally {
    conectando = false;
  }
}

async function conectarRedis() {
  await garantirConexaoRedis();
}

export async function obterClienteRedisConectado() {
  await garantirConexaoRedis();
  return obterClienteRedis();
}

export { conectarRedis, obterClienteRedis, obterClienteRedisConectado as obterCliente };