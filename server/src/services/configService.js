/* System configuration, cached per server instance (30 s) so permission checks stay cheap */
const SystemConfig = require('../models/SystemConfig');
const Department = require('../models/Department');
const { CAPS, HEAD_AUTHORISED, allows } = require('../config/permissions');

let cache = null; let cachedAt = 0;
const TTL = 30000;

async function getConfig(fresh = false) {
  if (!fresh && cache && Date.now() - cachedAt < TTL) return cache;
  let doc = await SystemConfig.findOne({ key: 'main' }).lean();
  if (!doc) { await SystemConfig.updateOne({ key: 'main' }, { $setOnInsert: { key: 'main' } }, { upsert: true }); doc = await SystemConfig.findOne({ key: 'main' }).lean(); }
  cache = doc; cachedAt = Date.now();
  return doc;
}
const resetCache = () => { cache = null; };

async function updateConfig(patch) {
  const doc = await SystemConfig.findOne({ key: 'main' }) || new SystemConfig({ key: 'main' });
  for (const k of Object.keys(patch)) { doc.set(k, patch[k]); doc.markModified(k); }
  await doc.save(); resetCache();
  return (await getConfig(true));
}

/* does this user (token payload) hold this capability? */
async function can(user, cap) {
  if (!user || !CAPS[cap]) return false;
  const cfg = await getConfig();
  if (allows(cfg.permissions, user.role, cap)) return true;
  if (user.role === 'head' && HEAD_AUTHORISED.includes(cap) && user.dept) {
    const d = await Department.findById(user.dept).select('allowHeadModify').lean();
    return !!(d && d.allowHeadModify);
  }
  return false;
}

async function capsOf(user) {
  const out = [];
  for (const c of Object.keys(CAPS)) if (await can(user, c)) out.push(c);
  return out;
}

const examTypes = async () => (await getConfig()).examTypes;

module.exports = { getConfig, updateConfig, resetCache, can, capsOf, examTypes };
