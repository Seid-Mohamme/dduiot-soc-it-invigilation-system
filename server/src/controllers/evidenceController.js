/* Evidence upload / download. Files live in the database (PostgreSQL) (Vercel has no disk). */
const Attachment = require('../models/Attachment');
const AttendanceRequest = require('../models/AttendanceRequest');
const MissedInvigilation = require('../models/MissedInvigilation');
const EventReport = require('../models/EventReport');

const fail = (status, message) => { const e = new Error(message); e.status = status; return e; };
const MAX_BYTES = 2.5 * 1024 * 1024;     // base64 inflates by 1/3 and Vercel allows ~4.5 MB bodies
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

/* POST /api/evidence  { filename, mimeType, data: <base64> }  - any logged-in user */
exports.upload = async (req, res, next) => {
  try {
    const filename = String(req.body.filename || 'evidence').replace(/[^\w.\- ()]/g, '_').slice(0, 120);
    const mimeType = String(req.body.mimeType || '').toLowerCase();
    if (!ALLOWED.includes(mimeType)) throw fail(400, 'Only photos (JPG, PNG, WEBP) and PDF files are allowed');
    const b64 = String(req.body.data || '').replace(/^data:[^;]+;base64,/, '');
    const buf = Buffer.from(b64, 'base64');
    if (!buf.length) throw fail(400, 'The file is empty');
    if (buf.length > MAX_BYTES) throw fail(413, 'The file is too large (max 2.5 MB). Photos are compressed automatically; for PDFs please send a smaller file.');
    /* quick magic-number check so a renamed .exe cannot pass as a picture/PDF */
    const sig = buf.subarray(0, 4).toString('hex');
    const okSig = (mimeType === 'application/pdf' && buf.subarray(0, 4).toString() === '%PDF')
      || (mimeType === 'image/png' && sig === '89504e47')
      || (mimeType === 'image/jpeg' && sig.startsWith('ffd8'))
      || (mimeType === 'image/webp' && buf.subarray(0, 4).toString() === 'RIFF');
    if (!okSig) throw fail(400, 'The file content does not match its type');

    const a = await Attachment.create({
      filename, mimeType, size: buf.length, data: buf,
      uploadedBy: req.user.id, invigilator: req.user.invigilatorId || null,
    });
    res.status(201).json({ _id: a._id, filename: a.filename, mimeType: a.mimeType, size: a.size });
  } catch (e) { next(e); }
};

/* GET /api/evidence/:id - staff, the uploader, or the invigilator the file belongs to */
exports.download = async (req, res, next) => {
  try {
    const a = await Attachment.findById(req.params.id).select('+data');
    if (!a) throw fail(404, 'File not found');
    const staff = ['head', 'coordinator'].includes(req.user.role);
    const mine = String(a.uploadedBy) === String(req.user.id);
    if (!staff && !mine) throw fail(403, 'You cannot open this file');
    res.set({
      'Content-Type': a.mimeType,
      'Content-Length': a.data.length,
      'Content-Disposition': `inline; filename="${a.filename}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=300',
    });
    res.send(a.data);
  } catch (e) { next(e); }
};

/* removes the file when the uploader discards it before sending the form */
exports.remove = async (req, res, next) => {
  try {
    const a = await Attachment.findOne({ _id: req.params.id, uploadedBy: req.user.id, linked: false });
    if (a) await a.deleteOne();
    res.json({ ok: true });
  } catch (e) { next(e); }
};
