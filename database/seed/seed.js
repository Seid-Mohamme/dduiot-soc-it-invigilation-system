/* =====================================================================
   Optional seeder (local development, PostgreSQL).  Run from the project root:
     npm run seed:admin   creates the System Administrator if none exists (safe, never deletes)
     npm run seed         DEMO: WIPES the database, then creates a demo department with
                          System Administrator, Department Head and Exam Coordinator accounts
   On Vercel / Netlify you normally do NOT need either: open the site and use the
   one-time "Create the System Administrator" screen instead.
   ===================================================================== */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', 'server', '.env') });
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { transaction, sql, closePool, ensureSchema, dbUrl, maskUrl } = require('../../server/src/db/orm');
const M = require('../../server/src/models');

const USERS_ONLY = process.argv.includes('--users-only');

(async () => {
  await sql('SELECT 1');
  console.log('[OK] Connected:', maskUrl(dbUrl()));
  await ensureSchema();
  const hash = (p) => bcrypt.hash(p, 10);
  try {
    if (USERS_ONLY) {
      if (await M.User.exists({ role: 'admin' })) { console.log('[OK] A System Administrator already exists - nothing changed.'); }
      else {
        const email = (process.env.ADMIN_EMAIL || 'admin@ddu.edu.et').toLowerCase(); const pw = process.env.ADMIN_PASSWORD || 'admin@1234';
        await M.User.create({ name: 'System Administrator', email, role: 'admin', passwordHash: await hash(pw), mustChangePassword: !process.env.ADMIN_PASSWORD });
        console.log('[OK] System Administrator created:', email, process.env.ADMIN_PASSWORD ? '' : '(password admin@1234 - change it at first login)');
      }
    } else {
      const tables = Object.values(M).map((m) => `"${m.table}"`).join(', ');
      await sql(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);
      const d = await M.Department.create({ name: 'Information Technology', code: 'IT', school: 'School of Computing' });
      await M.User.create([
        { name: 'System Administrator', email: 'admin@ddu.edu.et', role: 'admin', passwordHash: await hash('admin@1234') },
        { name: 'Mulugeta Bekele', email: 'head@ddu.edu.et', role: 'head', dept: d._id, passwordHash: await hash('head@1234') },
        { name: 'Hana Tesfaye', email: 'coordinator@ddu.edu.et', role: 'coordinator', dept: d._id, passwordHash: await hash('coord@1234') },
      ]);
      console.log('[OK] Demo created: admin@ddu.edu.et / admin@1234, head@ddu.edu.et / head@1234, coordinator@ddu.edu.et / coord@1234');
      console.log('     Login as the coordinator and press "Load sample data" on the dashboard.');
    }
  } finally { await closePool(); }
})().catch((e) => { console.error('[X]', e.message || e.code || e); process.exit(1); });
