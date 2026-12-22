// Loads backend/.env, if it exists, for the scripts run on the laptop (npm run
// backup, npm run migrate), so the Supabase connection string can live in that
// file. The API never loads it: on Render DATABASE_URL comes from the dashboard,
// and a local `npm run dev` must be pointed at a separate database on purpose, so
// it can't write to the live one by accident. Variables already set in the
// terminal win over the file.
const fs = require('node:fs');
const path = require('node:path');

const file = path.join(__dirname, '.env');
if (fs.existsSync(file)) process.loadEnvFile(file);
