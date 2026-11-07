import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';

import { seedUser } from './helpers/fixtures.js';
import { signToken, startServer, withSilencedErrors } from './helpers/http.js';
import {
  createMemoryDatabase,
  installMemoryDataSource,
  resetTestRedis,
  setupTestEnv,
} from './helpers/memory-db.js';

setupTestEnv();

const database = createMemoryDatabase();
await installMemoryDataSource(database);
const { createApp } = await import('../api/app.js');

const userToken = signToken({ id: 1, name: 'Alice' });
const otherUserToken = signToken({ id: 2, name: 'Bob' });
const adminToken = signToken({ id: 99, name: 'Admin', role: 'admin' });
let server;

before(async () => {
  server = await startServer(createApp);
});

after(async () => {
  await server.close();
});

beforeEach(() => {
  database.reset();
  resetTestRedis();
});

test('POST /users cria usuário e armazena hash bcrypt sem expor a senha', async () => {
  const response = await server.request('/users', {
    method: 'POST',
    body: { name: 'Carol', password: 'Senha@123' },
  });

  assert.equal(response.status, 201);
  assert.deepEqual(response.body, { id: 1, name: 'Carol' });
  assert.notEqual(database.tables.Users[0].password, 'Senha@123');
  assert.equal(database.tables.Users[0].role, 'user');
});

test('POST /users rejeita campos ausentes ou inválidos', async () => {
  const missing = await server.request('/users', { method: 'POST', body: { name: 'Carol' } });
  const weakPassword = await server.request('/users', {
    method: 'POST',
    body: { name: 'Carol', password: 'weak' },
  });

  assert.equal(missing.status, 400);
  assert.equal(weakPassword.status, 400);
  assert.ok(Array.isArray(missing.body.errors));
  assert.equal(database.tables.Users.length, 0);
});

test('GET /users/all exige token válido e omite hashes de senha', async () => {
  seedUser(database, { id: 1, name: 'Alice' });
  seedUser(database, { id: 2, name: 'Bob' });

  const anonymous = await server.request('/users/all');
  const listed = await server.request('/users/all', { token: userToken });

  assert.equal(anonymous.status, 401);
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.body, {
    data: [
      { id: 1, name: 'Alice' },
      { id: 2, name: 'Bob' },
    ],
    pagination: { page: 1, limit: 50 },
  });
});

test('GET /users/all pagina por cursor sem expor hashes de senha', async () => {
  seedUser(database, { id: 1, name: 'Alice' });
  seedUser(database, { id: 2, name: 'Bob' });
  seedUser(database, { id: 3, name: 'Carol' });

  const firstPage = await server.request('/users/all?cursor=0&limit=2', { token: userToken });
  const secondPage = await server.request(
    `/users/all?cursor=${firstPage.body.pagination.next_cursor}&limit=2`,
    { token: userToken },
  );

  assert.deepEqual(firstPage.body.data.map((user) => user.name), ['Alice', 'Bob']);
  assert.deepEqual(firstPage.body.pagination, { cursor: 0, limit: 2, next_cursor: 2 });
  assert.deepEqual(secondPage.body.data.map((user) => user.name), ['Carol']);
  assert.deepEqual(secondPage.body.pagination, { cursor: 2, limit: 2, next_cursor: null });
});

test('PATCH /users/:id permite apenas o próprio usuário ou admin e invalida o token', async () => {
  seedUser(database, { id: 1, name: 'Alice' });

  const forbidden = await server.request('/users/1', {
    method: 'PATCH', token: otherUserToken, body: { name: 'Changed' },
  });
  const updated = await server.request('/users/1', {
    method: 'PATCH', token: userToken, body: { name: 'Alicia', password: 'Nova@123' },
  });
  const revoked = await server.request('/users/all', { token: userToken });

  assert.equal(forbidden.status, 403);
  assert.equal(updated.status, 200);
  assert.deepEqual(updated.body, { id: 1, name: 'Alicia' });
  assert.notEqual(database.tables.Users[0].password, 'hashed-password');
  assert.equal(revoked.status, 401);
});

test('PATCH /users/:id valida o ID e exige ao menos um campo', async () => {
  const invalidId = await server.request('/users/nope', {
    method: 'PATCH', token: userToken, body: { name: 'Alice' },
  });
  const emptyUpdate = await server.request('/users/1', {
    method: 'PATCH', token: userToken, body: {},
  });

  assert.equal(invalidId.status, 400);
  assert.equal(emptyUpdate.status, 400);
});

test('DELETE /users/:id permite apenas o próprio usuário ou admin e revoga sessões', async () => {
  seedUser(database, { id: 1, name: 'Alice' });

  const forbidden = await server.request('/users/1', { method: 'DELETE', token: otherUserToken });
  const deleted = await server.request('/users/1', { method: 'DELETE', token: userToken });
  const revoked = await withSilencedErrors(() => server.request('/users/all', { token: userToken }));

  assert.equal(forbidden.status, 403);
  assert.equal(deleted.status, 204);
  assert.equal(database.tables.Users.length, 0);
  assert.equal(revoked.status, 401);
});

test('DELETE /users/:id retorna 400 para IDs inválidos e 404 para usuários inexistentes', async () => {
  const invalidId = await server.request('/users/0', { method: 'DELETE', token: userToken });
  const missing = await server.request('/users/55', { method: 'DELETE', token: adminToken });

  assert.equal(invalidId.status, 400);
  assert.equal(missing.status, 404);
});
