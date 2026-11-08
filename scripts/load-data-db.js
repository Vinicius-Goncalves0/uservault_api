import 'dotenv/config';
import pg from 'pg';

const { Client } = pg;

export const LOAD_USER_PREFIX = 'load-test-user-';
export const LOAD_PRODUCT_PREFIX = 'load-test-product-';
export const LOAD_ADMIN_NAME = 'load-test-admin';

export function createTestDatabaseClient() {
  if (!process.env.TEST_DATABASE_URL) {
    throw new Error('TEST_DATABASE_URL não foi definida.');
  }

  return new Client({
    connectionString: process.env.TEST_DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });
}

export async function cleanLoadData(client) {
  const userNamePattern = 'load-test-%';
  const productNamePattern = `${LOAD_PRODUCT_PREFIX}%`;

  const messages = await client.query(
    `DELETE FROM messages AS message
     USING orders AS order_record, users AS user_record
     WHERE message."order" = order_record.id
       AND order_record.user_id = user_record.id
       AND user_record.name LIKE $1`,
    [userNamePattern],
  );

  const items = await client.query(
    `DELETE FROM order_products AS item
     USING orders AS order_record, users AS user_record
     WHERE item.order_id = order_record.id
       AND order_record.user_id = user_record.id
       AND user_record.name LIKE $1`,
    [userNamePattern],
  );

  const orders = await client.query(
    `DELETE FROM orders AS order_record
     USING users AS user_record
     WHERE order_record.user_id = user_record.id
       AND user_record.name LIKE $1`,
    [userNamePattern],
  );

  const products = await client.query('DELETE FROM products WHERE name LIKE $1', [
    productNamePattern,
  ]);
  const users = await client.query('DELETE FROM users WHERE name LIKE $1', [
    userNamePattern,
  ]);

  return {
    messages: messages.rowCount,
    items: items.rowCount,
    orders: orders.rowCount,
    products: products.rowCount,
    users: users.rowCount,
  };
}
