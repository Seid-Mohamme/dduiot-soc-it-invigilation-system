/* Validate evidence ids sent from the client and mark them as attached.
   Only files uploaded by the SAME user can be attached (stops id guessing). */
const Attachment = require('../models/Attachment');

async function linkEvidence(ids, userId, invigilatorId = null) {
  const list = (Array.isArray(ids) ? ids : []).map(String).filter((x) => /^\d{1,10}$/.test(x)).slice(0, 5);
  if (!list.length) return [];
  const found = await Attachment.find({ _id: { $in: list }, uploadedBy: userId }).select('_id').lean();
  const ok = found.map((f) => f._id);
  if (ok.length) await Attachment.updateMany({ _id: { $in: ok } }, { linked: true, ...(invigilatorId ? { invigilator: invigilatorId } : {}) });
  return ok;
}

const EVIDENCE_FIELDS = 'filename mimeType size createdAt';
module.exports = { linkEvidence, EVIDENCE_FIELDS };
