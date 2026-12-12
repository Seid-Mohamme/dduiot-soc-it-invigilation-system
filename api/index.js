/* =====================================================================
   Vercel serverless entry point.
   Every request to /api/* is rewritten here (see vercel.json) and handled
   by the same Express app used for local development.
   ===================================================================== */
const app = require('../server/src/app');

module.exports = (req, res) => {
  /* safety net: make sure Express always sees the original /api/... path */
  if (!req.url.startsWith('/api')) req.url = '/api' + (req.url.startsWith('/') ? '' : '/') + req.url;
  return app(req, res);
};
