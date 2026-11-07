import {
  LOAD_ADMIN_NAME,
  LOAD_PRODUCT_PREFIX,
  LOAD_USER_PREFIX,
  cleanLoadData,
  createTestDatabaseClient,
} from './load-data-db.js';
import bcrypt from 'bcrypt';

function readPositiveInteger(name, defaultValue) {
  const value = Number(process.env[name] ?? defaultValue);

  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} deve ser um inteiro maior que zero.`);
  }

  return value;
}

const userCount = readPositiveInteger('LOAD_SEED_USERS', 1000);
const productCount = readPositiveInteger('LOAD_SEED_PRODUCTS', 5000);
const orderCount = readPositiveInteger('LOAD_SEED_ORDERS', 10000);
const client = createTestDatabaseClient();

await client.connect();
await client.query('BEGIN');

try {
  await cleanLoadData(client);

  await client.query(
    `INSERT INTO users (name, password)
     SELECT $1 || sequence, 'load-test-password'
     FROM generate_series(1, $2) AS sequence`,
    [LOAD_USER_PREFIX, userCount],
  );

  const adminPasswordHash = await bcrypt.hash('LoadTest@123', 10);
  await client.query(
    `INSERT INTO users (name, password, role)
     VALUES ($1, $2, 'admin')`,
    [LOAD_ADMIN_NAME, adminPasswordHash],
  );

  await client.query(
    `INSERT INTO products (name, price, quantity)
     SELECT $1 || sequence, 19.90, 100
     FROM generate_series(1, $2) AS sequence`,
    [LOAD_PRODUCT_PREFIX, productCount],
  );

  await client.query(
    `INSERT INTO orders (order_price, user_id, status)
     SELECT 19.90, user_record.id, 'Processing pedido'
     FROM generate_series(1, $1) AS sequence
     JOIN users AS user_record
       ON user_record.name = $2 || (((sequence - 1) % $3) + 1)`,
    [orderCount, LOAD_USER_PREFIX, userCount],
  );

  await client.query(
    `INSERT INTO order_products (order_id, product_id, quantity, total_price)
     SELECT order_record.id, product_record.id, 1, 19.90
     FROM (
       SELECT order_record.id, row_number() OVER (ORDER BY order_record.id) AS sequence
       FROM orders AS order_record
       JOIN users AS user_record ON user_record.id = order_record.user_id
       WHERE user_record.name LIKE $1
     ) AS order_record
     JOIN products AS product_record
       ON product_record.name = $2 || (((order_record.sequence - 1) % $3) + 1)`,
    [`${LOAD_USER_PREFIX}%`, LOAD_PRODUCT_PREFIX, productCount],
  );

  await client.query(
    `INSERT INTO messages ("order", status)
     SELECT order_record.id, 'Processing pedido'
     FROM orders AS order_record
     JOIN users AS user_record ON user_record.id = order_record.user_id
     WHERE user_record.name LIKE $1`,
    [`${LOAD_USER_PREFIX}%`],
  );

  const countResult = await client.query(
    `SELECT
       (SELECT count(*) FROM users WHERE name LIKE $1) AS users,
       (SELECT count(*) FROM products WHERE name LIKE $2) AS products,
       (SELECT count(*) FROM orders AS order_record JOIN users AS user_record ON user_record.id = order_record.user_id WHERE user_record.name LIKE $1) AS orders,
       (SELECT count(*) FROM order_products AS item JOIN orders AS order_record ON order_record.id = item.order_id JOIN users AS user_record ON user_record.id = order_record.user_id WHERE user_record.name LIKE $1) AS items,
       (SELECT count(*) FROM messages AS message JOIN orders AS order_record ON order_record.id = message."order" JOIN users AS user_record ON user_record.id = order_record.user_id WHERE user_record.name LIKE $1) AS messages`,
    [`${LOAD_USER_PREFIX}%`, `${LOAD_PRODUCT_PREFIX}%`],
  );

  await client.query('COMMIT');
  console.table(countResult.rows[0]);
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  await client.end();
}
