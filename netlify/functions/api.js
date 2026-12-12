/* =====================================================================
   Netlify entry point for the API (the Vercel equivalent is api/index.js).
   netlify.toml rewrites  /api/*  to this function; the same Express app runs here.
   ===================================================================== */
const serverless = require('serverless-http');
const app = require('../../server/src/app');

const run = serverless(app);

exports.handler = async (event, context) => {
  context.callbackWaitsForEmptyEventLoop = false;      // let the response return while the database pool stays open
  /* Express routes start with /api - make sure that is what it sees, whichever form Netlify passes */
  let p = String(event.path || '/').replace(/^\/\.netlify\/functions\/api/, '');
  if (!p.startsWith('/api')) p = '/api' + (p.startsWith('/') ? '' : '/') + p;
  event.path = p;
  return run(event, context);
};
