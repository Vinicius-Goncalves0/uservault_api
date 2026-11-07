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

test('GET /products lista campos do produto e retorna 404 para catálogo vazio', async () => {
  assert.equal((await server.request('/products')).status, 404);
  seedProduct(database, { name: 'Keyboard', price: '59.90', quantity: 4 });
  const response = await server.request('/products');

  assert.equal(response.status, 200);
  assert.deepEqual(response.body, {
    data: [{ id: 1, name: 'Keyboard', price: '59.90', quantity: 4 }],
    pagination: { page: 1, limit: 50 },
  });
});

test('GET /products pagina resultados e valida parâmetros de paginação', async () => {
  seedProduct(database, { name: 'Keyboard', price: '59.90' });
  seedProduct(database, { name: 'Mouse', price: '29.90' });

  const secondPage = await server.request('/products?page=2&limit=1&include_total=true');
  const invalid = await server.request('/products?page=0&limit=101');

  assert.equal(secondPage.status, 200);
  assert.deepEqual(secondPage.body.pagination, { page: 2, limit: 1, total: 2, total_pages: 2 });
  assert.deepEqual(secondPage.body.data.map((product) => product.name), ['Mouse']);
  assert.equal(invalid.status, 400);
});

test('GET /products pagina por cursor sem consultar páginas anteriores', async () => {
  seedProduct(database, { name: 'Keyboard', price: '59.90' });
  seedProduct(database, { name: 'Mouse', price: '29.90' });
  seedProduct(database, { name: 'Monitor', price: '199.90' });

  const firstPage = await server.request('/products?cursor=0&limit=2');
  const secondPage = await server.request(`/products?cursor=${firstPage.body.pagination.next_cursor}&limit=2`);

  assert.deepEqual(firstPage.body.data.map((product) => product.name), ['Keyboard', 'Mouse']);
  assert.deepEqual(firstPage.body.pagination, { cursor: 0, limit: 2, next_cursor: 2 });
  assert.deepEqual(secondPage.body.data.map((product) => product.name), ['Monitor']);
  assert.deepEqual(secondPage.body.pagination, { cursor: 2, limit: 2, next_cursor: null });
});

test('POST /products exige admin e valida nome e preço numérico positivo', async () => {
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

test('POST /products retorna erro controlado quando a persistência falha', async () => {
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

test('PATCH /products/:id altera apenas campos enviados e rejeita requisições inválidas', async () => {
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

test('DELETE /products/:id exige admin e diferencia produto removido de inexistente', async () => {
  seedProduct(database);
  const forbidden = await server.request('/products/1', { method: 'DELETE', token: userToken });
  const deleted = await server.request('/products/1', { method: 'DELETE', token: adminToken });
  const missing = await server.request('/products/1', { method: 'DELETE', token: adminToken });

  assert.equal(forbidden.status, 403);
  assert.equal(deleted.status, 204);
  assert.equal(missing.status, 404);
});

test('movimentação de estoque permite entrada e saída sem estoque negativo', async () => {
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

test('movimentação de estoque rejeita dados inválidos e diferencia produto inexistente', async () => {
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
