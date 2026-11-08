import assert from 'node:assert/strict';
import test from 'node:test';

import 'dotenv/config';
import pg from 'pg';

const { Client } = pg;

const databaseUrl = process.env.TEST_DATABASE_URL;
const ssl = process.env.TEST_DATABASE_SSL === 'false'
  ? false
  : { rejectUnauthorized: false };

if (!databaseUrl) {
  throw new Error(
    'TEST_DATABASE_URL não foi definida. Use um banco Supabase exclusivo para testes.',
  );
}

let savepointNumber = 0;

async function expectForeignKeyViolation(client, query) {
  const savepoint = `foreign_key_check_${savepointNumber += 1}`;
  await client.query(`SAVEPOINT ${savepoint}`);

  try {
    await assert.rejects(query, (error) => error?.code === '23503');
  } finally {
    await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
  }
}

test('models persistem defaults, precisão e chaves estrangeiras no PostgreSQL', async (t) => {
  const client = new Client({
    connectionString: databaseUrl,
    ssl,
  });

  await client.connect();
  await client.query('BEGIN');

  try {
    const userResult = await client.query(
      `INSERT INTO users (name, password)
       VALUES ($1, $2)
       RETURNING id, role, created_at`,
      ['integration-user', 'hashed-password'],
    );
    const user = userResult.rows[0];

    await t.test('Users aplica role e created_at padrão', () => {
      assert.equal(user.role, 'user');
      assert.ok(user.created_at instanceof Date);
    });

    const productResult = await client.query(
      `INSERT INTO products (name, price)
       VALUES ($1, $2)
       RETURNING id, quantity, price, created_at`,
      ['integration-product', '12.345'],
    );
    const product = productResult.rows[0];

    await t.test('Products aplica quantity padrão e NUMERIC(10,2)', () => {
      assert.equal(product.quantity, 0);
      assert.equal(product.price, '12.35');
      assert.ok(product.created_at instanceof Date);
    });

    await t.test('Orders rejeita user_id inexistente', async () => {
      await expectForeignKeyViolation(client, () =>
        client.query(
          'INSERT INTO orders (order_price, user_id) VALUES ($1, $2)',
          ['1.00', -999999],
        ),
      );
    });

    const orderResult = await client.query(
      `INSERT INTO orders (order_price, user_id)
       VALUES ($1, $2)
       RETURNING id, status, paid_at, created_at`,
      ['12.35', user.id],
    );
    const order = orderResult.rows[0];

    await t.test('Orders aplica status, paid_at e created_at padrão', () => {
      assert.equal(order.status, 'Processing pedido');
      assert.equal(order.paid_at, null);
      assert.ok(order.created_at instanceof Date);
    });

    await t.test('OrderProducts rejeita order_id e product_id inexistentes', async () => {
      await expectForeignKeyViolation(client, () =>
        client.query(
          `INSERT INTO order_products (order_id, product_id, quantity, total_price)
           VALUES ($1, $2, $3, $4)`,
          [-999999, product.id, 1, '12.35'],
        ),
      );
      await expectForeignKeyViolation(client, () =>
        client.query(
          `INSERT INTO order_products (order_id, product_id, quantity, total_price)
           VALUES ($1, $2, $3, $4)`,
          [order.id, -999999, 1, '12.35'],
        ),
      );
    });

    await client.query(
      `INSERT INTO order_products (order_id, product_id, quantity, total_price)
       VALUES ($1, $2, $3, $4)`,
      [order.id, product.id, 1, '12.35'],
    );

    await t.test('Messages rejeita order inexistente', async () => {
      await expectForeignKeyViolation(client, () =>
        client.query(
          'INSERT INTO messages ("order", status) VALUES ($1, $2)',
          [-999999, 'Processing pedido'],
        ),
      );
    });

    const messageResult = await client.query(
      `INSERT INTO messages ("order", status)
       VALUES ($1, $2)
       RETURNING "order", update_status_date`,
      [order.id, 'Processing pedido'],
    );

    await t.test('Messages aplica update_status_date e referencia o pedido', () => {
      assert.equal(messageResult.rows[0].order, order.id);
      assert.ok(messageResult.rows[0].update_status_date instanceof Date);
    });
  } finally {
    await client.query('ROLLBACK');
    await client.end();
  }
});
