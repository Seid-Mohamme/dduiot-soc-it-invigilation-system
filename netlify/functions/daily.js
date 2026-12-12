/* Netlify scheduled function: the same daily job Vercel Cron runs (07:00 Ethiopia time).
   Schedule is set in netlify.toml.  Needs the CRON_SECRET environment variable. */
const { connectDB } = require('../../server/src/config/database');
const { daily } = require('../../server/src/controllers/cronController');

exports.handler = async () => {
  if (!process.env.CRON_SECRET) return { statusCode: 200, body: 'CRON_SECRET not set - daily job skipped' };
  await connectDB();
  let result = {};
  const res = { status() { return res; }, json(o) { result = o; return res; } };
  await daily({ headers: { authorization: 'Bearer ' + process.env.CRON_SECRET } }, res, (e) => { result = { error: e && e.message }; });
  console.log('[daily]', JSON.stringify(result));
  return { statusCode: 200, body: JSON.stringify(result) };
};
