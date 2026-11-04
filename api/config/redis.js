import { createClient } from 'redis';

let clienteRedis;

export function configurarClienteRedis(cliente) {
  clienteRedis = cliente;
}

function obterClienteRedis() {
  if (!clienteRedis) {
    clienteRedis = createClient({ url: process.env.URL_REDIS });
    clienteRedis.on('error', (erro) => {
      console.error('Erro no cliente Redis:', erro.message);
    });
  }

  return clienteRedis;
}

async function conectarRedis() {
  const cliente = obterClienteRedis();

  if (!cliente.isOpen) {
    await cliente.connect();
  }
}

export { conectarRedis, obterClienteRedis };
