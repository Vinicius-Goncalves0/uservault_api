import 'dotenv/config';
import { randomUUID } from 'node:crypto';

import { cleanLoadData, createTestDatabaseClient } from './load-data-db.js';

const target = process.env.LOAD_TEST_URL ?? 'http://127.0.0.1:8080';
const requests = Number(process.env.LOAD_WRITE_REQUESTS ?? 20);
const concurrency = Number(process.env.LOAD_WRITE_CONCURRENCY ?? 5);
const timeoutMs = Number(process.env.LOAD_WRITE_TIMEOUT_MS ?? 10_000);
const adminName = process.env.LOAD_TEST_AUTH_NAME ?? 'load-test-admin';
const adminPassword = process.env.LOAD_TEST_AUTH_PASSWORD ?? 'LoadTest@123';

if (!Number.isInteger(requests) || requests < 1) throw new Error('LOAD_WRITE_REQUESTS deve ser inteiro positivo.');
if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error('LOAD_WRITE_CONCURRENCY deve ser inteiro positivo.');
if (!Number.isInteger(timeoutMs) || timeoutMs < 1) throw new Error('LOAD_WRITE_TIMEOUT_MS deve ser inteiro positivo.');
if (!process.env.TEST_DATABASE_URL) throw new Error('TEST_DATABASE_URL deve apontar para um banco exclusivo de testes.');

async function request(path, { method = 'GET', token, body } = {}) {
  const response = await fetch(new URL(path, target), {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const responseBody = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`${method} ${path}: HTTP ${response.status} ${JSON.stringify(responseBody)}`);
  return responseBody;
}

async function login(name, password) {
  return (await request('/auth', { method: 'POST', body: { name, password } })).token;
}

async function parallel(items, worker) {
  let next = 0;
  const results = [];
  async function run() {
    while (next < items.length) {
      const item = items[next++];
      results.push(await worker(item));
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, run));
  return results;
}

const client = createTestDatabaseClient();
const suffix = randomUUID();
const userName = `load-test-write-${suffix}`;
const productName = `load-test-product-write-${suffix}`;
let productId;

await client.connect();

try {
  await client.query('BEGIN');
  await cleanLoadData(client);
  await client.query('COMMIT');

  const adminToken = await login(adminName, adminPassword);
  await request('/users', { method: 'POST', body: { name: userName, password: 'LoadTest@123' } });
  const userToken = await login(userName, 'LoadTest@123');
  const product = await request('/products', {
    method: 'POST', token: adminToken, body: { name: productName, price: 19.9 },
  });
  productId = product.id;
  await request(`/products/${productId}/stock-movements`, {
    method: 'PATCH', token: adminToken, body: { type: 'in', quantity: requests * 2 },
  });

  const startedAt = performance.now();
  const orders = await parallel(Array.from({ length: requests }), () => request('/orders', {
    method: 'POST', token: userToken, body: { items: [{ product_id: productId, quantity: 1 }] },
  }));
  await parallel(orders, (order) => request(`/orders/${order.id}/checkout`, {
    method: 'POST', token: userToken, body: { payment: { method: 'pix' } },
  }));
  await parallel(Array.from({ length: requests }), () => request(`/products/${productId}/stock-movements`, {
    method: 'PATCH', token: adminToken, body: { type: 'out', quantity: 1 },
  }));
  const elapsedMs = performance.now() - startedAt;

  const verification = await client.query(
    `SELECT
       (SELECT quantity FROM products WHERE id = $1) AS stock,
       (SELECT count(*) FROM orders WHERE user_id = (SELECT id FROM users WHERE name = $2)) AS orders,
       (SELECT count(*) FROM orders WHERE user_id = (SELECT id FROM users WHERE name = $2) AND status = 'Aprovado') AS approved,
       (SELECT count(*) FROM messages WHERE status = 'Aprovado' AND "order" IN (SELECT id FROM orders WHERE user_id = (SELECT id FROM users WHERE name = $2))) AS messages`,
    [productId, userName],
  );
  const result = verification.rows[0];
  const expected = String(requests);
  if (String(result.stock) !== '0' || result.orders !== expected || result.approved !== expected || result.messages !== expected) {
    throw new Error(`Invariante de escrita violada: ${JSON.stringify(result)}`);
  }

  console.table({
    requisições: requests,
    concorrência: concurrency,
    'tempo total (ms)': elapsedMs.toFixed(2),
    estoque: result.stock,
    pedidos: result.orders,
    aprovados: result.approved,
    mensagens_aprovadas: result.messages,
  });
} finally {
  await client.query('BEGIN');
  await cleanLoadData(client);
  await client.query('COMMIT');
  await client.end();
}
