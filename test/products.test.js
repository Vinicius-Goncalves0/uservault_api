import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';

import { seedProduct } from './helpers/fixtures.js';
import { signToken, startServer } from './helpers/http.js';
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
const adminToken = signToken({ id: 99, name: 'Admin', role: 'admin' });
let server;

before(async () => { server = await startServer(createApp); });
after(async () => { await server.close(); });
beforeEach(() => { database.reset(); resetTestRedis(); });

test('GET /products lists product fields and returns 404 for an empty catalog', async () => {
  assert.equal((await server.request('/products')).status, 404);
  seedProduct(database, { name: 'Keyboard', price: '59.90', quantity: 4 });
  const response = await server.request('/products');

  assert.equal(response.status, 200);
  assert.deepEqual(response.body, [{
    id: 1, name: 'Keyboard', price: '59.90', quantity: 4,
  }]);
});

test('POST /products requires admin and validates name and positive numeric price', async () => {
  const forbidden = await server.request('/products', {
    method: 'POST', token: userToken, body: { name: 'Mouse', price: 20 },
  });
  const invalid = await server.request('/products', {
    method: 'POST', token: adminToken, body: { name: 'A', price: 0 },
  });
  const created = await server.request('/products', {
    method: 'POST', token: adminToken, body: { name: 'Mouse', price: 20 },
  });

  assert.equal(forbidden.status, 403);
  assert.equal(invalid.status, 400);
  assert.equal(created.status, 201);
  assert.deepEqual(created.body, { id: 1, name: 'Mouse', price: 'R$ 20,00', quantity: 0 });
  assert.equal(database.tables.Products[0].quantity, 0);
});

test('POST /products returns a controlled error when persistence fails', async () => {
  database.failNextSave('Products', new Error('database unavailable'));
  const originalError = console.error;
  console.error = () => {};
  let response;
  try {
    response = await server.request('/products', {
      method: 'POST', token: adminToken, body: { name: 'Mouse', price: 20 },
    });
  } finally {
    console.error = originalError;
  }

  assert.equal(response.status, 500);
  assert.deepEqual(response.body, { error: 'Failed to create product' });
});

test('PATCH /products/:id changes only provided fields and rejects invalid requests', async () => {
  seedProduct(database, { name: 'Mouse', price: '20.00', quantity: 3 });
  const forbidden = await server.request('/products/1', {
    method: 'PATCH', token: userToken, body: { price: 25 },
  });
  const invalid = await server.request('/products/abc', {
    method: 'PATCH', token: adminToken, body: { price: 25 },
  });
  const updated = await server.request('/products/1', {
    method: 'PATCH', token: adminToken, body: { price: 25 },
  });

  assert.equal(forbidden.status, 403);
  assert.equal(invalid.status, 400);
  assert.equal(updated.status, 200);
  assert.equal(database.tables.Products[0].name, 'Mouse');
  assert.equal(Number(database.tables.Products[0].price), 25);
  assert.equal(database.tables.Products[0].quantity, 3);
});

test('DELETE /products/:id requires admin and distinguishes deleted from missing product', async () => {
  seedProduct(database);
  const forbidden = await server.request('/products/1', { method: 'DELETE', token: userToken });
  const deleted = await server.request('/products/1', { method: 'DELETE', token: adminToken });
  const missing = await server.request('/products/1', { method: 'DELETE', token: adminToken });

  assert.equal(forbidden.status, 403);
  assert.equal(deleted.status, 204);
  assert.equal(missing.status, 404);
});

test('stock movement allows admin entry and exit without allowing negative inventory', async () => {
  seedProduct(database, { quantity: 5 });
  const entry = await server.request('/products/1/stock-movements', {
    method: 'PATCH', token: adminToken, body: { type: 'in', quantity: 3 },
  });
  const exit = await server.request('/products/1/stock-movements', {
    method: 'PATCH', token: adminToken, body: { type: 'out', quantity: 2 },
  });
  const insufficient = await server.request('/products/1/stock-movements', {
    method: 'PATCH', token: adminToken, body: { type: 'out', quantity: 7 },
  });
  const forbidden = await server.request('/products/1/stock-movements', {
    method: 'PATCH', token: userToken, body: { type: 'in', quantity: 1 },
  });

  assert.equal(entry.status, 200);
  assert.equal(entry.body.quantity, 8);
  assert.equal(exit.status, 200);
  assert.equal(exit.body.quantity, 6);
  assert.equal(insufficient.status, 409);
  assert.match(insufficient.body.message, /only 6 items/i);
  assert.equal(database.tables.Products[0].quantity, 6);
  assert.equal(forbidden.status, 403);
});

test('stock movement rejects invalid payloads and distinguishes missing products', async () => {
  seedProduct(database, { quantity: 2 });
  const invalid = await server.request('/products/1/stock-movements', {
    method: 'PATCH', token: adminToken, body: { type: 'sideways', quantity: 1.5 },
  });
  const missing = await server.request('/products/999/stock-movements', {
    method: 'PATCH', token: adminToken, body: { type: 'in', quantity: 1 },
  });
  const invalidId = await server.request('/products/abc/stock-movements', {
    method: 'PATCH', token: adminToken, body: { type: 'in', quantity: 1 },
  });

  assert.equal(invalid.status, 400);
  assert.equal(missing.status, 404);
  assert.equal(invalidId.status, 400);
});
