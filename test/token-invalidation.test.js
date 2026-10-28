import assert from 'node:assert/strict';
import test from 'node:test';

import bcrypt from 'bcrypt';
import { criarServicoAuth } from '../api/service/authService.js';
import { criarValidadorAuth } from '../api/middleware/authMiddleware.js';

process.env.JWT_SECRET = 'segredo-de-teste-com-mais-de-32-caracteres';

function criarRedisEmMemoria() {
  const valores = new Map();

  return {
    async incr(chave) {
      const valor = Number(valores.get(chave) || 0) + 1;
      valores.set(chave, String(valor));
      return valor;
    },
    async expire() {
      return 1;
    },
    async get(chave) {
      return valores.get(chave) || null;
    },
  };
}

function criarResposta() {
  return {
    statusCode: null,
    corpo: null,
    status(codigo) {
      this.statusCode = codigo;
      return this;
    },
    json(corpo) {
      this.corpo = corpo;
      return this;
    },
  };
}

async function executarMiddleware(middleware, token) {
  const req = { headers: { authorization: `Bearer ${token}` } };
  const res = criarResposta();
  let proximoFoiChamado = false;

  await middleware(req, res, () => {
    proximoFoiChamado = true;
  });

  return { req, res, proximoFoiChamado };
}

test('invalida o token anterior após um novo login do mesmo usuário', async () => {
  const redis = criarRedisEmMemoria();
  const senha = 'Senha@123';
  const hashSenha = await bcrypt.hash(senha, 10);
  const repositorioUsuarios = {
    async findOneBy({ name }) {
      return name === 'ana'
        ? { id: 7, name: 'ana', password: hashSenha, role: 'admin' }
        : null;
    },
  };
  const auth = criarServicoAuth({ repositorioUsuarios, clienteRedis: redis });
  const validateAuth = criarValidadorAuth({ obterCliente: () => redis });

  const tokenAntigo = await auth('ana', senha);
  const antesDoNovoLogin = await executarMiddleware(validateAuth, tokenAntigo);

  assert.equal(antesDoNovoLogin.proximoFoiChamado, true);
  assert.equal(antesDoNovoLogin.req.loggedUser.id, 7);

  const tokenNovo = await auth('ana', senha);
  const depoisDoNovoLogin = await executarMiddleware(validateAuth, tokenAntigo);
  const tokenAtual = await executarMiddleware(validateAuth, tokenNovo);

  assert.equal(depoisDoNovoLogin.proximoFoiChamado, false);
  assert.equal(depoisDoNovoLogin.res.statusCode, 401);
  assert.match(depoisDoNovoLogin.res.corpo.erro, /Token revogado/);
  assert.equal(tokenAtual.proximoFoiChamado, true);
  assert.equal(tokenAtual.req.loggedUser.id, 7);
});
