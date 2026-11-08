import { cleanLoadData, createTestDatabaseClient } from './load-data-db.js';

const client = createTestDatabaseClient();
await client.connect();
await client.query('BEGIN');

try {
  const deleted = await cleanLoadData(client);
  await client.query('COMMIT');
  console.table(deleted);
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  await client.end();
}
