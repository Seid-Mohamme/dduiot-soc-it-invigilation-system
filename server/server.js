/* =====================================================================
   LOCAL development / self-hosting entry point  (node server/server.js)
   On Vercel / Netlify this file is NOT used - api/index.js (or the Netlify
   function) hands requests to the same Express app instead.
   ===================================================================== */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });  // server/.env
require('dotenv').config();                                         // or ./.env (root)

const app = require('./src/app');
const { connectDB, maskUrl } = require('./src/config/database');

const PORT = process.env.PORT || 5050;

connectDB()
  .then(() => {
    app.listen(PORT, () => console.log(`[OK] API server running on http://localhost:${PORT}`));
  })
  .catch((e) => {
    const code = e.code || (e.errors && e.errors[0] && e.errors[0].code);
    console.error('[X] PostgreSQL connection failed:', e.message || code || e);
    console.error('    Database address used:', maskUrl());
    if (code === 'ECONNREFUSED' || code === 'ENOTFOUND') console.error('    -> start PostgreSQL (docker compose up -d) or set DATABASE_URL in server/.env');
    else if (code === '28P01') console.error('    -> wrong database user or password in DATABASE_URL');
    else if (code === '3D000') console.error('    -> the database does not exist yet: createdb invigilation');
    process.exit(1);
  });
