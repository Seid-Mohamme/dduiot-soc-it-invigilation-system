/* Creates / updates all tables in the database named by DATABASE_URL (safe to run again; never deletes data). */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', 'server', '.env') });
require('dotenv').config();
const { ensureSchema, closePool, dbUrl, maskUrl } = require('../server/src/db/orm');
require('../server/src/models');
ensureSchema().then(() => console.log('[OK] Tables are ready in', maskUrl(dbUrl()))).catch((e) => { console.error('[X]', e.message || e.code || e); process.exitCode = 1; }).finally(closePool);
