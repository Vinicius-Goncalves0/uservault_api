import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';

import { seedProduct } from './helpers/fixtures.js';
import { signToken, startServer, withSilencedErrors } from './helpers/http.js';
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
const otherUserToken = signToken({ id: 2, name: 'Bob', role: 'user' });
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

async function createOrder(token, items, extra = {}) {
  const response = await server.request('/orders', {
    method: 'POST',
    token,
    body: { items, ...extra },
  });

  assert.equal(response.status, 201, JSON.stringify(response.body));

  return response.body;
}

function checkout(orderId, payment, token = userToken) {
  return server.request(`/orders/${orderId}/checkout`, {
    method: 'POST',
    token,
    body: { payment },
  });
}

function stockOf(productId) {
  return database.tables.Products.find((product) => product.id === productId).quantity;
}

function messagesWithStatus(status) {
  return database.tables.Messages.filter((message) => message.status === status);
}

test('POST /orders creates a pending order with server-side totals and a message', async () => {
  const product = seedProduct(database, { price: '19.90', quantity: 10 });
  const order = await createOrder(userToken, [{ product_id: product.id, quantity: 3 }]);

  assert.equal(order.status, 'Processing pedido');
  assert.equal(order.user_id, 1);
  assert.equal(order.order_price, 59.7);
  assert.match(order.order_price_formatted, /R\$/);
  assert.equal(order.items.length, 1);
  assert.equal(order.items[0].quantity, 3);
  assert.equal(order.items[0].unit_price, 19.9);
  assert.equal(order.items[0].total_price, 59.7);
  assert.equal(order.paid_at, null);

  assert.equal(database.tables.Orders.length, 1);
  assert.equal(database.tables.OrderProducts.length, 1);
  assert.equal(database.tables.Messages.length, 1);
  assert.equal(database.tables.Messages[0].order, order.id);
  assert.equal(database.tables.Messages[0].status, 'Processing pedido');
});

test('POST /orders sums duplicated product ids and ignores user_id from the body', async () => {
  const product = seedProduct(database, { price: '10.00' });
  const order = await createOrder(
    userToken,
    [
      { product_id: product.id, quantity: 1 },
      { product_id: product.id, quantity: 2 },
    ],
    { user_id: 999 },
  );

  assert.equal(order.user_id, 1);
  assert.equal(order.items.length, 1);
  assert.equal(order.items[0].quantity, 3);
  assert.equal(order.order_price, 30);
});

test('POST /orders validates token, body and product existence', async () => {
  const noToken = await server.request('/orders', {
    method: 'POST',
    body: { items: [{ product_id: 1, quantity: 1 }] },
  });
  const emptyItems = await server.request('/orders', {
    method: 'POST',
    token: userToken,
    body: { items: [] },
  });
  const invalidQuantity = await server.request('/orders', {
    method: 'POST',
    token: userToken,
    body: { items: [{ product_id: 1, quantity: 0 }] },
  });
  const missingProduct = await server.request('/orders', {
    method: 'POST',
    token: userToken,
    body: { items: [{ product_id: 12345, quantity: 1 }] },
  });

  assert.equal(noToken.status, 401);
  assert.equal(emptyItems.status, 400);
  assert.equal(invalidQuantity.status, 400);
  assert.equal(missingProduct.status, 404);
  assert.equal(missingProduct.body.error, 'Product not found');
  assert.equal(missingProduct.body.product_id, 12345);
  assert.equal(database.tables.Orders.length, 0);
});

test('GET /orders scopes regular users and shows everything to admins', async () => {
  const product = seedProduct(database);
  const aliceOrder = await createOrder(userToken, [{ product_id: product.id, quantity: 1 }]);
  const bobOrder = await createOrder(otherUserToken, [{ product_id: product.id, quantity: 1 }]);

  const alice = await server.request('/orders', { token: userToken });
  const bob = await server.request('/orders', { token: otherUserToken });
  const admin = await server.request('/orders', { token: adminToken });

  assert.equal(alice.status, 200);
  assert.deepEqual(alice.body.map((order) => order.id), [aliceOrder.id]);
  assert.deepEqual(bob.body.map((order) => order.id), [bobOrder.id]);
  assert.equal(admin.body.length, 2);
});

test('GET /orders returns 404 when the authenticated user has no orders', async () => {
  const response = await server.request('/orders', { token: userToken });

  assert.equal(response.status, 404);
  assert.deepEqual(response.body, { error: 'No orders found.' });
});

test('GET /orders/:id returns 403 for a third party and 404/400 correctly', async () => {
  const product = seedProduct(database);
  const order = await createOrder(userToken, [{ product_id: product.id, quantity: 1 }]);

  const forbidden = await server.request(`/orders/${order.id}`, { token: otherUserToken });
  const missing = await server.request('/orders/9999', { token: userToken });
  const invalid = await server.request('/orders/abc', { token: userToken });
  const owner = await server.request(`/orders/${order.id}`, { token: userToken });

  assert.equal(forbidden.status, 403);
  assert.equal(missing.status, 404);
  assert.equal(invalid.status, 400);
  assert.equal(owner.status, 200);
  assert.equal(owner.body.id, order.id);
});

test('pix checkout approves, decrements stock and records the new status', async () => {
  const product = seedProduct(database, { price: '19.90', quantity: 10 });
  const order = await createOrder(userToken, [{ product_id: product.id, quantity: 3 }]);

  const response = await checkout(order.id, { method: 'pix' });

  assert.equal(response.status, 200);
  assert.equal(response.body.order.status, 'Aprovado');
  assert.ok(response.body.order.paid_at);
  assert.equal(response.body.order.order_price, 59.7);
  assert.equal(response.body.payment.status, 'approved');
  assert.match(response.body.payment.transaction_id, /^pix_/);
  assert.equal(stockOf(product.id), 7);
  assert.equal(database.tables.Orders[0].status, 'Aprovado');
  assert.equal(messagesWithStatus('Aprovado').length, 1);
  assert.equal(messagesWithStatus('Aprovado')[0].order, order.id);
});

test('card ending in 0000 is declined and never touches stock', async () => {
  const product = seedProduct(database, { quantity: 10 });
  const order = await createOrder(userToken, [{ product_id: product.id, quantity: 2 }]);

  const response = await checkout(order.id, {
    method: 'card',
    card_number: '4111111111110000',
    holder_name: 'Alice Doe',
  });

  assert.equal(response.status, 402);
  assert.equal(response.body.error, 'Payment declined');
  assert.equal(response.body.reason, 'card_declined');
  assert.equal(database.tables.Orders[0].status, 'Pagamento recusado');
  assert.equal(stockOf(product.id), 10);
  assert.equal(messagesWithStatus('Aprovado').length, 0);
  assert.equal(messagesWithStatus('Pagamento recusado').length, 1);
});

test('insufficient stock returns 409 and changes nothing', async () => {
  const enough = seedProduct(database, { quantity: 10 });
  const short = seedProduct(database, { quantity: 1 });
  const order = await createOrder(userToken, [
    { product_id: enough.id, quantity: 2 },
    { product_id: short.id, quantity: 2 },
  ]);

  const response = await checkout(order.id, { method: 'pix' });

  assert.equal(response.status, 409);
  assert.equal(response.body.error, 'Insufficient stock.');
  assert.equal(response.body.product_id, short.id);
  assert.equal(response.body.available, 1);
  assert.equal(stockOf(enough.id), 10);
  assert.equal(stockOf(short.id), 1);
  assert.equal(database.tables.Orders[0].status, 'Processing pedido');
  assert.equal(database.tables.Messages.length, 1);
});

test('a second checkout of the same order returns 409 and does not decrement again', async () => {
  const product = seedProduct(database, { quantity: 10 });
  const order = await createOrder(userToken, [{ product_id: product.id, quantity: 3 }]);

  const first = await checkout(order.id, { method: 'pix' });
  const second = await checkout(order.id, { method: 'pix' });

  assert.equal(first.status, 200);
  assert.equal(second.status, 409);
  assert.equal(second.body.error, 'Order is not awaiting payment');
  assert.equal(second.body.status, 'Aprovado');
  assert.equal(stockOf(product.id), 7);
  assert.equal(messagesWithStatus('Aprovado').length, 1);
});

test('checkout rejects a third party and validates the payment body', async () => {
  const product = seedProduct(database);
  const order = await createOrder(userToken, [{ product_id: product.id, quantity: 1 }]);

  const forbidden = await checkout(order.id, { method: 'pix' }, otherUserToken);
  const invalidPayment = await checkout(order.id, { method: 'card' });
  const invalidId = await server.request('/orders/abc/checkout', {
    method: 'POST',
    token: userToken,
    body: { payment: { method: 'pix' } },
  });
  const missing = await checkout(9999, { method: 'pix' });

  assert.equal(forbidden.status, 403);
  assert.equal(invalidPayment.status, 400);
  assert.equal(invalidId.status, 400);
  assert.equal(missing.status, 404);
  assert.equal(database.tables.Orders[0].status, 'Processing pedido');
});

test('concurrent checkouts of the same order produce exactly one approval', { timeout: 10000 }, async () => {
  const product = seedProduct(database, { quantity: 10 });
  const order = await createOrder(userToken, [{ product_id: product.id, quantity: 3 }]);

  const releases = [];
  let arrivals = 0;
  let notifyAllArrived;
  const allArrived = new Promise((resolve) => {
    notifyAllArrived = resolve;
  });

  database.onBeforeTransaction(
    () =>
      new Promise((resolve) => {
        releases[arrivals] = resolve;
        arrivals += 1;

        if (arrivals === 2) {
          notifyAllArrived();
        }
      }),
  );

  const pendingCheckouts = [
    checkout(order.id, { method: 'pix' }),
    checkout(order.id, { method: 'pix' }),
  ];

  await allArrived;
  releases[0]();
  await Promise.race(pendingCheckouts);
  releases[1]();

  const responses = await Promise.all(pendingCheckouts);
  const statuses = responses.map((response) => response.status).sort((a, b) => a - b);

  assert.deepEqual(statuses, [200, 409]);
  assert.equal(stockOf(product.id), 7);
  assert.equal(messagesWithStatus('Aprovado').length, 1);
});

test('a messaging failure rolls back order creation and checkout', async () => {
  const product = seedProduct(database, { quantity: 10 });

  database.failNextSave('Messages', new Error('broker unavailable'));

  const failedCreation = await withSilencedErrors(() =>
    server.request('/orders', {
      method: 'POST',
      token: userToken,
      body: { items: [{ product_id: product.id, quantity: 1 }] },
    }),
  );

  assert.equal(failedCreation.status, 500);
  assert.equal(database.tables.Orders.length, 0);
  assert.equal(database.tables.OrderProducts.length, 0);

  const order = await createOrder(userToken, [{ product_id: product.id, quantity: 3 }]);

  database.failNextSave('Messages', new Error('broker unavailable'));

  const failedCheckout = await withSilencedErrors(() => checkout(order.id, { method: 'pix' }));

  assert.equal(failedCheckout.status, 500);
  assert.equal(stockOf(product.id), 10);
  assert.equal(database.tables.Orders[0].status, 'Processing pedido');
  assert.equal(database.tables.Orders[0].paid_at, null);
});

test('PATCH /orders/:id/status is admin-only and follows the fulfilment flow', async () => {
  const product = seedProduct(database, { quantity: 10 });
  const order = await createOrder(userToken, [{ product_id: product.id, quantity: 1 }]);

  await checkout(order.id, { method: 'pix' });

  const forbidden = await server.request(`/orders/${order.id}/status`, {
    method: 'PATCH',
    token: userToken,
    body: { status: 'Em separação' },
  });
  const packing = await server.request(`/orders/${order.id}/status`, {
    method: 'PATCH',
    token: adminToken,
    body: { status: 'Em separação' },
  });
  const shipped = await server.request(`/orders/${order.id}/status`, {
    method: 'PATCH',
    token: adminToken,
    body: { status: 'Enviado' },
  });
  const outForDelivery = await server.request(`/orders/${order.id}/status`, {
    method: 'PATCH',
    token: adminToken,
    body: { status: 'Em rota de entrega' },
  });
  const delivered = await server.request(`/orders/${order.id}/status`, {
    method: 'PATCH',
    token: adminToken,
    body: { status: 'Entregue' },
  });
  const invalidJump = await server.request(`/orders/${order.id}/status`, {
    method: 'PATCH',
    token: adminToken,
    body: { status: 'Entregue' },
  });

  assert.equal(forbidden.status, 403);
  assert.equal(packing.status, 200);
  assert.equal(packing.body.status, 'Em separação');
  assert.equal(shipped.body.status, 'Enviado');
  assert.equal(outForDelivery.body.status, 'Em rota de entrega');
  assert.equal(delivered.body.status, 'Entregue');
  assert.equal(invalidJump.status, 409);
  assert.equal(invalidJump.body.error, 'Invalid status transition');
  assert.equal(messagesWithStatus('Em rota de entrega').length, 1);
  assert.equal(messagesWithStatus('Entregue').length, 1);
  assert.equal(database.tables.Messages.length, 6);
  assert.equal(messagesWithStatus('Em separação').length, 1);
  assert.equal(messagesWithStatus('Enviado').length, 1);
});

test('quantity above 1000 is rejected with 400', async () => {
  const product = seedProduct(database);
  const single = await server.request('/orders', {
    method: 'POST',
    token: userToken,
    body: { items: [{ product_id: product.id, quantity: 1001 }] },
  });
  const summed = await server.request('/orders', {
    method: 'POST',
    token: userToken,
    body: {
      items: [
        { product_id: product.id, quantity: 600 },
        { product_id: product.id, quantity: 600 },
      ],
    },
  });

  assert.equal(single.status, 400);
  assert.equal(summed.status, 400);
  assert.equal(summed.body.error, 'Quantity per product must not exceed 1000');
});

test('POST /orders enforces the maximum item count before persisting anything', async () => {
  const product = seedProduct(database);
  const tooManyItems = Array.from({ length: 51 }, () => ({
    product_id: product.id,
    quantity: 1,
  }));
  const response = await server.request('/orders', {
    method: 'POST', token: userToken, body: { items: tooManyItems },
  });

  assert.equal(response.status, 400);
  assert.equal(database.tables.Orders.length, 0);
  assert.equal(database.tables.OrderProducts.length, 0);
  assert.equal(database.tables.Messages.length, 0);
});

test('POST /orders rejects totals beyond the supported monetary range without side effects', async () => {
  const product = seedProduct(database, { price: '99999999.99' });
  const response = await server.request('/orders', {
    method: 'POST',
    token: userToken,
    body: { items: [{ product_id: product.id, quantity: 2 }] },
  });

  assert.equal(response.status, 400);
  assert.deepEqual(response.body, { error: 'Order total is too high' });
  assert.equal(database.tables.Orders.length, 0);
  assert.equal(database.tables.OrderProducts.length, 0);
  assert.equal(database.tables.Messages.length, 0);
});

test('checkout cannot bypass the required order status transitions', async () => {
  const product = seedProduct(database);
  const order = await createOrder(userToken, [{ product_id: product.id, quantity: 1 }]);
  const prematureDelivery = await server.request(`/orders/${order.id}/status`, {
    method: 'PATCH', token: adminToken, body: { status: 'Entregue' },
  });
  const invalidStatus = await server.request(`/orders/${order.id}/status`, {
    method: 'PATCH', token: adminToken, body: { status: 'Unknown' },
  });

  assert.equal(prematureDelivery.status, 409);
  assert.equal(prematureDelivery.body.error, 'Invalid status transition');
  assert.equal(invalidStatus.status, 400);
  assert.equal(database.tables.Orders[0].status, 'Processing pedido');
  assert.equal(database.tables.Messages.length, 1);
});
