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
const AppDataSource = await installMemoryDataSource(database);
const { createApp } = await import('../api/app.js');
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
  AppDataSource.query = async (_sql, [adjustment, productId]) => {
    const product = database.tables.Products.find((item) => item.id === productId);

    if (!product || product.quantity + adjustment < 0) {
      return [];
    }

    product.quantity += adjustment;
    return [{ ...product }];
  };
});

test('stock movement responses match the product listing and preserve the numeric price', async () => {
  const product = seedProduct(database, {
    name: 'Macbook',
    price: '7299.99',
    quantity: 9,
  });

  for (const movement of [
    { type: 'in', quantity: 2 },
    { type: 'out', quantity: 2 },
  ]) {
    const response = await server.request(`/products/${product.id}/stock-movements`, {
      method: 'PATCH',
      token: adminToken,
      body: movement,
    });
    const listing = await server.request('/products');

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, listing.body[0]);
    assert.equal(response.body.price, '7299.99');
  }
});
