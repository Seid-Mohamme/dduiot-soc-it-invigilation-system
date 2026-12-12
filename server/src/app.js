/* Express app - shared by local server.js and the Vercel function (api/index.js) */
const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const { connectDB, configProblems, isConnected } = require('./config/database');

const app = express();
app.disable('x-powered-by');

/* CORS: same-origin on Vercel (site + API share one domain), so it is OFF by
   default. Set CORS_ORIGIN (comma separated) only to allow another website. */
if (process.env.CORS_ORIGIN) {
  app.use(cors({ origin: process.env.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean) }));
}
/* Vercel rejects request bodies above ~4.5 MB, so stay just below it */
app.use(express.json({ limit: '4mb' }));

/* ---- health check (works even when the database is down) ---- */
app.get('/api/health', (req, res) => res.json({
  ok: true,
  db: isConnected() ? 'connected' : 'not connected yet',
  database: 'PostgreSQL',
  missingConfig: configProblems(),
  time: new Date().toISOString(),
}));

/* ---- every other /api request: validate config + make sure PostgreSQL is connected (tables are created on first use) ---- */
app.use('/api', async (req, res, next) => {
  const missing = configProblems();
  if (missing.length) {
    return res.status(503).json({
      message: 'Server is not configured yet. Add these environment variables in Vercel ' +
        '(Project -> Settings -> Environment Variables) and redeploy: ' + missing.join(', '),
    });
  }
  try { await connectDB(); next(); }
  catch (e) {
    console.error('[DB]', e.message);
    res.status(503).json({
      message: 'Cannot reach the database (' + (e.code || e.message || 'unknown error') + '). Check that DATABASE_URL is correct and the PostgreSQL ' +
        'server is running (Neon / Supabase need SSL: set DB_SSL=true).',
    });
  }
});

/* ---- API routes ---- */
app.use('/api', require('./utils/audit').auditMiddleware);
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/telegram', require('./routes/telegramRoutes'));
app.use('/api', require('./routes/statsRoutes'));
app.use('/api/exams', require('./routes/examRoutes'));
app.use('/api/invigilators', require('./routes/invigilatorRoutes'));
app.use('/api/assignments', require('./routes/assignmentRoutes'));
app.use('/api/missed', require('./routes/missedRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/feedback', require('./routes/feedbackRoutes'));
app.use('/api/requests', require('./routes/requestRoutes'));
app.use('/api/brief', require('./routes/briefRoutes'));
app.use('/api/plans', require('./routes/planRoutes'));
app.use('/api/duty-reports', require('./routes/dutyReportRoutes'));
app.use('/api', require('./routes/adminRoutes'));
app.use('/api/events', require('./routes/eventRoutes'));
app.use('/api/evidence', require('./routes/evidenceRoutes'));
app.get('/api/cron/daily', require('./controllers/cronController').daily);
app.use('/api', (req, res) => res.status(404).json({ message: 'Not found' }));

/* ---- local / self-hosted: also serve the built frontend (Vercel serves it itself) ---- */
const dist = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(path.join(dist, 'index.html'))) {
  app.use(express.static(dist));
  app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

/* ---- central error handler ---- */
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  let status = err.status || 500;
  let msg = err.message;
  if (err.code === 11000) { status = 400; msg = 'Duplicate value: ' + Object.values(err.keyValue || {}).join(', '); }
  else if (err.name === 'ValidationError') { status = 400; msg = Object.values(err.errors || {}).map((e) => e.message).join('; ') || err.message; }
  else if (err.name === 'CastError') { status = 400; msg = 'Invalid ' + err.path; }
  else if (err.type === 'entity.too.large') { status = 413; msg = 'The request is too large (max 4 MB)'; }
  else if (status === 500 && process.env.NODE_ENV === 'production') msg = 'Something went wrong on the server';
  if (status >= 500) console.error('[ERROR]', req.method, req.path, '-', err.message);
  res.status(status).json({ message: msg });
});

module.exports = app;
