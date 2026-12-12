/* PostgreSQL connection + automatic table creation (cached for serverless).
   The first request on a fresh database creates every table (AUTO_SETUP, on by default). */
const { sql, ensureSchema, dbUrl, maskUrl } = require('../db/orm');
require('../models');

const isProd = process.env.NODE_ENV === 'production';
const cached = global.__dduInvigPg || (global.__dduInvigPg = { promise: null, ready: false });

/* which required settings are missing (used for a friendly 503 message) */
function configProblems() {
  const p = [];
  if (!dbUrl()) p.push('DATABASE_URL');
  if (isProd && !process.env.JWT_SECRET) p.push('JWT_SECRET');
  return p;
}

function connectDB() {
  if (cached.ready) return Promise.resolve(true);
  if (!cached.promise) {
    cached.promise = (async () => {
      await sql('SELECT 1');
      if (String(process.env.AUTO_SETUP || 'true').toLowerCase() !== 'false') await ensureSchema();
      cached.ready = true;
      console.log('[OK] PostgreSQL connected:', maskUrl(dbUrl()));
      return true;
    })().catch((e) => { cached.promise = null; throw e; });
  }
  return cached.promise;
}
const isConnected = () => cached.ready;

module.exports = { connectDB, configProblems, isConnected, maskUrl: (u) => maskUrl(u || dbUrl()) };
