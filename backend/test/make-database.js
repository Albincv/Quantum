// Makes the database in DATABASE_URL and fills it as the API does on its first start.
// setup.js runs this in a process of its own and waits for it, so a test file finds the
// database ready as soon as it has required setup.js.
const { Client } = require('pg');
const { init } = require('../db');
const { close } = require('../pg');

async function main() {
  const own = new URL(process.env.DATABASE_URL);
  const client = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await client.connect();
  await client.query(`CREATE DATABASE ${own.pathname.slice(1)}`);
  await client.end();
  await init();
  await close();
}

main().catch((error) => {
  console.error(`Could not make a test database: ${error.message || error.code}. Is Postgres running at TEST_DATABASE_URL?`);
  process.exit(1);
});
