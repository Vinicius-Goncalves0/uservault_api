import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';

import { seedProduct } from './helpers/fixtures.js';
import { signToken, startServer } from './helpers/http.js';
import {
  createMemoryDatabase,
  installMemoryDataSource,
  setupTestEnv,
} from './helpers/memory-db.js';

setupTestEnv();

const database = createMemoryDatabase();
await installMemoryDataSource(database);
const { createApp } = await import('../api/app.js');

const userToken = signToken({ id: 1, name: 'Alice', role: 'user' });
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
});

async function createOrder(productId, quantity = 1) {
  const response = await server.request('/orders', {
    method: 'POST',
    token: userToken,
    body: { items: [{ product_id: productId, quantity }] },
  });

  assert.equal(response.status, 201, JSON.stringify(response.body));

  return response.body;
}

async function seedOrderFlow() {
  const product = seedProduct(database, { quantity: 10 });
  const firstOrder = await createOrder(product.id, 2);
  const secondOrder = await createOrder(product.id, 1);

  const checkout = await server.request(`/orders/${firstOrder.id}/checkout`, {
    method: 'POST',
    token: userToken,
    body: { payment: { method: 'pix' } },
  });

  assert.equal(checkout.status, 200);

  return { firstOrder, secondOrder };
}

test('GET /messages retorna 401 sem token e 403 para usuário comum', async () => {
  const withoutToken = await server.request('/messages');
  const regularUser = await server.request('/messages', { token: userToken });

  assert.equal(withoutToken.status, 401);
  assert.equal(regularUser.status, 403);
  assert.equal(regularUser.body.error, 'Access denied!');
});

test('GET /messages retorna 404 ao admin quando não há mensagens', async () => {
  const response = await server.request('/messages', { token: adminToken });

  assert.equal(response.status, 404);
  assert.equal(response.body.error, 'No messages found.');
});

test('GET /messages reflete os status gerados pelos fluxos de pedido', async () => {
  const { firstOrder, secondOrder } = await seedOrderFlow();

  const response = await server.request('/messages', { token: adminToken });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.length, 3);
  assert.deepEqual(
    response.body.data.map((message) => message.status),
    ['Aprovado', 'Processing pedido', 'Processing pedido'],
  );
  assert.deepEqual(Object.keys(response.body.data[0]).sort(), [
    'id',
    'order',
    'status',
    'update_status_date',
  ]);
  assert.equal(response.body.data[0].order, firstOrder.id);
  assert.equal(response.body.data[1].order, secondOrder.id);
  assert.deepEqual(response.body.pagination, { page: 1, limit: 50 });
});

test('GET /messages filtra por order_id e status', async () => {
  const { firstOrder } = await seedOrderFlow();

  const byOrder = await server.request(`/messages?order_id=${firstOrder.id}`, { token: adminToken });
  const byStatus = await server.request('/messages?status=Aprovado', { token: adminToken });

  assert.equal(byOrder.status, 200);
  assert.equal(byOrder.body.data.length, 2);
  assert.equal(byOrder.body.data.every((message) => message.order === firstOrder.id), true);
  assert.equal(byStatus.status, 200);
  assert.equal(byStatus.body.data.length, 1);
  assert.equal(byStatus.body.data[0].status, 'Aprovado');
});

test('GET /messages pagina por cursor sem percorrer páginas anteriores', async () => {
  await seedOrderFlow();

  const firstPage = await server.request('/messages?cursor=0&limit=2', { token: adminToken });
  const secondPage = await server.request(
    `/messages?cursor=${firstPage.body.pagination.next_cursor}&limit=2`,
    { token: adminToken },
  );

  assert.deepEqual(firstPage.body.data.map((message) => message.id), [1, 2]);
  assert.deepEqual(firstPage.body.pagination, { cursor: 0, limit: 2, next_cursor: 2 });
  assert.deepEqual(secondPage.body.data.map((message) => message.id), [3]);
  assert.deepEqual(secondPage.body.pagination, { cursor: 2, limit: 2, next_cursor: null });
});

test('GET /messages rejeita filtros inválidos com 400', async () => {
  const invalidStatus = await server.request('/messages?status=NOPE', { token: adminToken });
  const invalidOrder = await server.request('/messages?order_id=abc', { token: adminToken });
  const invalidPagination = await server.request('/messages?page=0&limit=101', { token: adminToken });

  for (const response of [invalidStatus, invalidOrder, invalidPagination]) {
    assert.equal(response.status, 400);
    assert.ok(Array.isArray(response.body.errors));
  }
});

test('GET /messages/:id retorna mensagem ao admin e valida acesso', async () => {
  await seedOrderFlow();
  const [message] = database.tables.Messages;

  const found = await server.request(`/messages/${message.id}`, { token: adminToken });
  const missing = await server.request('/messages/9999', { token: adminToken });
  const invalid = await server.request('/messages/abc', { token: adminToken });
  const forbidden = await server.request(`/messages/${message.id}`, { token: userToken });

  assert.equal(found.status, 200);
  assert.equal(found.body.id, message.id);
  assert.equal(found.body.status, message.status);
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error, 'Message not found');
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error, 'Invalid message id');
  assert.equal(forbidden.status, 403);
});
