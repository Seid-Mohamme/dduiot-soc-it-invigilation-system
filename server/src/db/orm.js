/* =====================================================================
   PostgreSQL data layer.

   Real relational tables (with foreign keys, unique indexes and JSONB only for
   small nested lists), plus a thin model API (find / findById / create / save /
   populate / lean ...) so the controllers read like normal application code.

   - ids are integers in the database and strings ("12") in the API / JSON
   - every model is declared with define(); tables are created automatically by
     ensureSchema() (CREATE TABLE IF NOT EXISTS + ADD COLUMN IF NOT EXISTS)
   ===================================================================== */
const { Pool, types } = require('pg');
const { AsyncLocalStorage } = require('async_hooks');

types.setTypeParser(20, (v) => Number(v));     // bigint  -> number
types.setTypeParser(1700, (v) => Number(v));   // numeric -> number

const als = new AsyncLocalStorage();
let pool = null;

const isLocalUrl = (u) => /@(localhost|127\.0\.0\.1|db|postgres)(:|\/|$)/i.test(u);
function dbUrl() { return process.env.DATABASE_URL || process.env.POSTGRES_URL || (process.env.NODE_ENV === 'production' ? '' : 'postgres://ddu:ddu@localhost:5432/invigilation'); }
const maskUrl = (u) => String(u).replace(/\/\/([^:/@]+):([^@]*)@/, '//$1:***@');

function getPool() {
  if (pool) return pool;
  const url = dbUrl();
  if (!url) throw new Error('DATABASE_URL is not set');
  const sslEnv = String(process.env.DB_SSL || '').toLowerCase();
  const ssl = sslEnv === 'false' ? false : (sslEnv === 'true' || /sslmode=require/i.test(url) || !isLocalUrl(url)) ? { rejectUnauthorized: false } : false;
  pool = new Pool({ connectionString: url.replace(/[?&]sslmode=[^&]*/i, ''), ssl, max: Number(process.env.DB_POOL_MAX || (process.env.VERCEL || process.env.NETLIFY ? 3 : 10)), connectionTimeoutMillis: 10000, idleTimeoutMillis: 20000 });
  pool.on('error', (e) => console.error('[DB pool]', e.message));
  return pool;
}
async function sql(text, params = []) {
  const store = als.getStore();
  try { return await (store ? store.client : getPool()).query(text, params); }
  catch (e) { throw mapPgError(e); }
}
async function transaction(fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const out = await als.run({ client }, fn);
    await client.query('COMMIT');
    return out;
  } catch (e) { try { await client.query('ROLLBACK'); } catch { /* ignore */ } throw e; }
  finally { client.release(); }
}
async function closePool() { if (pool) { await pool.end(); pool = null; } }

function mapPgError(e) {
  if (!e || !e.code) return e;
  if (e.code === '23505') {
    const m = /Key \((.+?)\)=\((.+?)\)/.exec(e.detail || '');
    e.keyValue = m ? { [m[1].replace(/"/g, '')]: m[2] } : {};
    e.code = 11000; return e;
  }
  if (e.code === '23503') { const x = new Error('A related record does not exist (or is still in use)'); x.status = 400; x.cause = e; return x; }
  if (e.code === '23502') { const x = new Error('A required value is missing'); x.status = 400; x.cause = e; return x; }
  if (e.code === '22P02' || e.code === '22003') { const x = new Error('Invalid value'); x.name = 'CastError'; x.path = 'value'; x.status = 400; return x; }
  return e;
}

/* ------------------------------ field types ------------------------------ */
const T = {
  str: (o = {}) => ({ t: 'str', ...o }), num: (o = {}) => ({ t: 'num', ...o }), int: (o = {}) => ({ t: 'int', ...o }),
  bool: (o = {}) => ({ t: 'bool', ...o }), date: (o = {}) => ({ t: 'date', ...o }), ref: (model, o = {}) => ({ t: 'ref', ref: model, ...o }),
  json: (o = {}) => ({ t: 'json', ...o }), idList: (o = {}) => ({ t: 'json', arr: true, def: () => [], ...o }), bytes: (o = {}) => ({ t: 'bytes', select: false, ...o }),
};
const snake = (s) => s.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
const qi = (c) => '"' + c + '"';
const PGTYPE = { str: 'text', num: 'double precision', int: 'integer', bool: 'boolean', date: 'timestamptz', ref: 'integer', json: 'jsonb', bytes: 'bytea' };
const ARRTYPE = { str: 'text[]', num: 'float8[]', int: 'int[]', bool: 'boolean[]', date: 'timestamptz[]', ref: 'int[]' };

const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
function intId(v) {
  if (v === null || v === undefined || v === '') return null;
  const x = typeof v === 'object' ? (v._id !== undefined ? v._id : v.id) : v;
  if (x === null || x === undefined || x === '') return null;
  const n = Number(x);
  if (!Number.isInteger(n) || n < 1 || n > 2147483647) { const e = new Error('Invalid id'); e.name = 'CastError'; e.path = '_id'; e.status = 400; throw e; }
  return n;
}
const asStrId = (v) => { const n = intId(v); return n === null ? null : String(n); };

const registry = {};
const STRICT = () => process.env.ORM_STRICT === '1';

/* ------------------------------ model factory ------------------------------ */
function define(name, table, fieldSpec, opts = {}) {
  const timestamps = opts.timestamps !== false;
  const fields = { ...fieldSpec };
  if (timestamps) { fields.createdAt = T.date(); fields.updatedAt = T.date(); }
  const names = Object.keys(fields);
  const colOf = (f) => (f === '_id' || f === 'id' ? 'id' : snake(f));
  const defaultCols = names.filter((f) => fields[f].select !== false);

  function Model(data = {}) {
    const doc = Object.create(Model.docProto);
    Object.defineProperty(doc, '_loaded', { value: new Set(names), writable: true, enumerable: false });
    for (const f of names) {
      const spec = fields[f]; let v = data[f];
      if (v === undefined) v = typeof spec.def === 'function' ? spec.def() : clone(spec.def);
      if (v === undefined) v = spec.t === 'json' && spec.arr ? [] : null;
      doc[f] = spec.t === 'ref' && v !== null ? asStrId(v) : v;
    }
    return doc;
  }
  Model.schema = { path: (n) => ({ enumValues: (fields[n] && fields[n].enum) || [] }) };   // used by controllers that list allowed values
  Model.modelName = name; Model.table = table; Model.fields = fields; Model.names = names; Model.colOf = colOf; Model.opts = opts;

  const proto = {
    toObject() { return plain(this); },
    toJSON() { return plain(this); },
    set(k, v) { this[k] = v; return this; },
    markModified() {},
    async save() { return saveDoc(Model, this); },
    async deleteOne() { await sql(`DELETE FROM ${qi(table)} WHERE id=$1`, [intId(this._id)]); return { deletedCount: 1 }; },
    async populate(path, select) { await populateDocs(Model, [this], normalizePop(path, select), false); return this; },
  };
  Object.defineProperty(proto, 'id', { get() { return this._id; }, enumerable: false });
  Model.docProto = proto;

  Model.find = (filter = {}) => new Query(Model, 'find', filter);
  Model.findOne = (filter = {}) => new Query(Model, 'findOne', filter);
  Model.findById = (id) => (id === null || id === undefined || id === '' ? new Query(Model, 'null') : new Query(Model, 'findOne', { _id: id }));
  Model.countDocuments = (filter = {}) => new Query(Model, 'count', filter);
  Model.estimatedDocumentCount = () => new Query(Model, 'count', {});
  Model.exists = (filter = {}) => new Query(Model, 'exists', filter);
  Model.create = async (data) => {
    if (Array.isArray(data)) { const out = []; for (const d of data) out.push(await new Model(d).save()); return out; }
    return new Model(data).save();
  };
  Model.insertMany = async (rows, o = {}) => {
    const out = [];
    for (const r of rows) {
      try { out.push(await new Model(r).save()); } catch (e) { if (o.ordered === false && (e.code === 11000 || e.name === 'ValidationError')) continue; throw e; }
    }
    return out;
  };
  Model.deleteMany = async (filter = {}) => { const p = []; const w = where(Model, filter, p); const r = await sql(`DELETE FROM ${qi(table)}${w ? ' WHERE ' + w : ''}`, p); return { deletedCount: r.rowCount }; };
  Model.deleteOne = async (filter = {}) => { const p = []; const w = where(Model, filter, p); const r = await sql(`DELETE FROM ${qi(table)} WHERE id IN (SELECT id FROM ${qi(table)}${w ? ' WHERE ' + w : ''} LIMIT 1)`, p); return { deletedCount: r.rowCount }; };
  Model.findByIdAndDelete = async (id) => { if (id === null || id === undefined) return null; const r = await sql(`DELETE FROM ${qi(table)} WHERE id=$1 RETURNING id`, [intId(id)]); return r.rows[0] ? { _id: String(r.rows[0].id) } : null; };
  Model.updateOne = (filter, update, o = {}) => runUpdate(Model, filter, update, { ...o, many: false });
  Model.updateMany = (filter, update, o = {}) => runUpdate(Model, filter, update, { ...o, many: true });
  Model.findByIdAndUpdate = (id, update, o = {}) => new Query(Model, 'fou', { _id: id }, { update, o });
  Model.findOneAndUpdate = (filter, update, o = {}) => new Query(Model, 'fou', filter, { update, o });
  Model.resyncSequence = () => sql(`SELECT setval(pg_get_serial_sequence('${table}','id'), GREATEST((SELECT COALESCE(MAX(id),0) FROM ${qi(table)}),1), (SELECT COUNT(*)>0 FROM ${qi(table)}))`);
  registry[name] = Model;
  return Model;
}

const plain = (doc) => {
  const o = {};
  for (const k of Object.keys(doc)) { const v = doc[k]; o[k] = v && typeof v.toObject === 'function' && !(v instanceof Date) ? v.toObject() : v; }
  return o;
};

/* ------------------------------ value conversion ------------------------------ */
function fromDb(spec, v) {
  if (v === null || v === undefined) {
    if (spec.t !== 'json') return null;
    if (spec.arr) return [];
    const d = typeof spec.def === 'function' ? spec.def() : clone(spec.def);
    return d === undefined ? null : d;
  }
  if (spec.t === 'ref') return String(v);
  return v;
}
function toDb(spec, v, path) {
  if (v === undefined) v = null;
  if (v === null) return spec.t === 'json' ? JSON.stringify(spec.arr ? [] : null) : null;
  switch (spec.t) {
    case 'ref': return intId(v);
    case 'str': return typeof v === 'string' ? v : String(v);
    case 'int': case 'num': { if (v === '') return null; const n = Number(v); if (Number.isNaN(n)) { const e = new Error(`Invalid number for ${path}`); e.name = 'CastError'; e.path = path; e.status = 400; throw e; } return spec.t === 'int' ? Math.round(n) : n; }
    case 'bool': return !!v;
    case 'date': { if (v === '') return null; const d = v instanceof Date ? v : new Date(v); if (Number.isNaN(d.getTime())) { const e = new Error(`Invalid date for ${path}`); e.name = 'CastError'; e.path = path; e.status = 400; throw e; } return d; }
    case 'json': return JSON.stringify(spec.arr ? (Array.isArray(v) ? v.map((x) => (x && typeof x === 'object' && x._id ? String(x._id) : typeof x === 'object' ? x : String(x))) : []) : v);
    case 'bytes': return Buffer.isBuffer(v) ? v : Buffer.from(v);
    default: return v;
  }
}
function validationError(errors) { const e = new Error('Validation failed'); e.name = 'ValidationError'; e.status = 400; e.errors = Object.fromEntries(Object.entries(errors).map(([k, m]) => [k, { message: m }])); e.message = Object.values(errors).join('; '); return e; }

/* apply trim/case, check required / enum / min on the given values (mutates `vals`) */
function prepare(Model, vals, { requireAll }) {
  const errors = {};
  for (const f of Model.names) {
    const spec = Model.fields[f];
    if (!requireAll && !(f in vals)) continue;
    let v = vals[f];
    if (spec.t === 'str' && typeof v === 'string') { if (spec.trim) v = v.trim(); if (spec.upper) v = v.toUpperCase(); if (spec.lower) v = v.toLowerCase(); vals[f] = v; }
    if (spec.required && (v === null || v === undefined || v === '')) { errors[f] = `Path \`${f}\` is required.`; continue; }
    if (spec.enum && v !== null && v !== undefined && !spec.enum.includes(v)) errors[f] = `\`${v}\` is not a valid value for \`${f}\`.`;
    if (spec.min !== undefined && typeof v === 'number' && v < spec.min) errors[f] = `Path \`${f}\` (${v}) is less than minimum allowed value (${spec.min}).`;
  }
  if (Object.keys(errors).length) throw validationError(errors);
}

async function saveDoc(Model, doc) {
  const now = new Date();
  const isNew = !doc._id;
  const loaded = [...doc._loaded].filter((f) => Model.names.includes(f));
  const vals = {};
  for (const f of loaded) vals[f] = doc[f];
  if (Model.fields.updatedAt && loaded.includes('updatedAt')) vals.updatedAt = now;
  if (isNew && Model.fields.createdAt) vals.createdAt = vals.createdAt || now;
  prepare(Model, vals, { requireAll: isNew });
  for (const f of loaded) if (f in vals) doc[f] = vals[f];
  const entries = [];
  for (const f of loaded) {
    const spec = Model.fields[f];
    if (f === 'createdAt' && !isNew) continue;
    entries.push({ col: Model.colOf(f), val: toDb(spec, vals[f], f), cast: spec.t === 'json' ? '::jsonb' : '' });
  }
  if (isNew && doc._explicitId) entries.unshift({ col: 'id', val: intId(doc._explicitId), cast: '' });
  const params = entries.map((e) => e.val);
  if (isNew) {
    const text = entries.length
      ? `INSERT INTO ${qi(Model.table)} (${entries.map((e) => qi(e.col)).join(',')}) VALUES (${entries.map((e, i) => `$${i + 1}${e.cast}`).join(',')}) RETURNING id`
      : `INSERT INTO ${qi(Model.table)} DEFAULT VALUES RETURNING id`;
    const r = await sql(text, params);
    doc._id = String(r.rows[0].id);
  } else if (entries.length) {
    await sql(`UPDATE ${qi(Model.table)} SET ${entries.map((e, i) => `${qi(e.col)}=$${i + 1}${e.cast}`).join(',')} WHERE id=$${params.length + 1}`, [...params, intId(doc._id)]);
  }
  return doc;
}

/* ------------------------------ filters ------------------------------ */
function where(Model, filter, params) {
  const parts = [];
  for (const [key, cond] of Object.entries(filter || {})) {
    if (cond === undefined) continue;
    if (key === '$or' || key === '$and' || key === '$nor') {
      const subs = cond.map((f) => where(Model, f, params)).filter(Boolean);
      if (!subs.length) continue;
      parts.push(key === '$or' ? `(${subs.map((s) => `(${s})`).join(' OR ')})` : key === '$and' ? subs.map((s) => `(${s})`).join(' AND ') : `NOT (${subs.map((s) => `(${s})`).join(' OR ')})`);
      continue;
    }
    const fname = key === 'id' ? '_id' : key;
    const spec = fname === '_id' ? { t: 'ref' } : Model.fields[fname];
    if (!spec) { if (STRICT()) throw new Error(`Unknown filter field "${key}" on ${Model.modelName}`); continue; }
    const c = `${qi(Model.table)}.${qi(fname === '_id' ? 'id' : Model.colOf(fname))}`;
    parts.push(condition(spec, c, cond, params, key));
  }
  return parts.join(' AND ');
}
function condition(spec, c, cond, params, key) {
  const isOp = cond && typeof cond === 'object' && !(cond instanceof Date) && !(cond instanceof RegExp) && !Buffer.isBuffer(cond) && !Array.isArray(cond) && Object.keys(cond).some((k) => k[0] === '$') && !('_id' in cond);
  const push = (v) => { params.push(v); return `$${params.length}`; };
  const one = (v) => { if (spec.t === 'ref') return intId(v); if (spec.t === 'str') return String(v); if (spec.t === 'date') return v instanceof Date ? v : new Date(v); return v; };
  const arrParam = (arr) => { const type = ARRTYPE[spec.t] || 'text[]'; return `${push(arr.map(one))}::${type}`; };
  const idArr = (arr) => `${push(arr.filter((x) => x !== null && x !== undefined).map((x) => String(spec.t === 'ref' ? intId(x) : (x && x._id) || x)))}::text[]`;
  const jsonListHas = (v) => `${c} @> ${push(JSON.stringify([String(v && v._id ? v._id : v)]))}::jsonb`;
  const jsonListAny = (arr) => `EXISTS (SELECT 1 FROM jsonb_array_elements_text(${c}) e WHERE e = ANY(${idArr(arr)}))`;

  if (spec.t === 'json') {
    if (!spec.arr) throw new Error(`Cannot filter on JSON field "${key}"`);
    if (!isOp) return jsonListHas(cond);
    const out = [];
    for (const [op, val] of Object.entries(cond)) {
      if (op === '$ne') out.push(`NOT (${jsonListHas(val)})`);
      else if (op === '$in') out.push(jsonListAny(val));
      else if (op === '$nin') out.push(`NOT (${jsonListAny(val)})`);
      else throw new Error(`Unsupported operator ${op} on ${key}`);
    }
    return out.join(' AND ');
  }
  if (cond === null) return `${c} IS NULL`;
  if (cond instanceof RegExp) return `${c} ${cond.flags.includes('i') ? '~*' : '~'} ${push(cond.source)}`;
  if (!isOp) return `${c} = ${push(one(cond))}`;
  const out = [];
  for (const [op, val] of Object.entries(cond)) {
    switch (op) {
      case '$eq': out.push(val === null ? `${c} IS NULL` : `${c} = ${push(one(val))}`); break;
      case '$ne': out.push(val === null ? `${c} IS NOT NULL` : `(${c} IS NULL OR ${c} <> ${push(one(val))})`); break;
      case '$gt': out.push(`${c} > ${push(one(val))}`); break;
      case '$gte': out.push(`${c} >= ${push(one(val))}`); break;
      case '$lt': out.push(`${c} < ${push(one(val))}`); break;
      case '$lte': out.push(`${c} <= ${push(one(val))}`); break;
      case '$in': { const nonNull = val.filter((x) => x !== null && x !== undefined); const hasNull = nonNull.length !== val.length; out.push(`(${nonNull.length ? `${c} = ANY(${arrParam(nonNull)})` : 'FALSE'}${hasNull ? ` OR ${c} IS NULL` : ''})`); break; }
      case '$nin': { const nonNull = val.filter((x) => x !== null && x !== undefined); out.push(`(${c} IS NULL OR NOT (${c} = ANY(${arrParam(nonNull)})))`); break; }
      case '$exists': out.push(val ? `${c} IS NOT NULL` : `${c} IS NULL`); break;
      case '$regex': out.push(`${c} ~* ${push(val instanceof RegExp ? val.source : String(val))}`); break;
      default: throw new Error(`Unsupported operator ${op} on ${key}`);
    }
  }
  return out.join(' AND ');
}

/* ------------------------------ updates ------------------------------ */
function splitUpdate(update) {
  const set = {}; let addToSet = {}; let setOnInsert = {};
  for (const [k, v] of Object.entries(update || {})) {
    if (k === '$set') Object.assign(set, v);
    else if (k === '$setOnInsert') setOnInsert = v;
    else if (k === '$addToSet') addToSet = v;
    else if (k[0] === '$') throw new Error(`Unsupported update operator ${k}`);
    else set[k] = v;
  }
  return { set, addToSet, setOnInsert };
}
function equalityFields(Model, filter) {
  const o = {};
  for (const [k, v] of Object.entries(filter || {})) { if (k[0] !== '$' && Model.fields[k] && (v === null || typeof v !== 'object' || v instanceof Date)) o[k] = v; }
  return o;
}
async function runUpdate(Model, filter, update, { upsert = false, many = false, returnIds = false } = {}) {
  const { set, addToSet, setOnInsert } = splitUpdate(update);
  for (const k of Object.keys(set)) { if (!Model.fields[k]) { if (STRICT()) throw new Error(`Unknown update field "${k}" on ${Model.modelName}`); delete set[k]; } }
  const vals = { ...set }; prepare(Model, vals, { requireAll: false });
  if (Model.fields.updatedAt) vals.updatedAt = new Date();
  const p = []; const w = where(Model, filter, p);
  const idsRes = await sql(`SELECT id FROM ${qi(Model.table)}${w ? ' WHERE ' + w : ''}${many ? '' : ' LIMIT 1'}`, p);
  const ids = idsRes.rows.map((r) => r.id);
  if (!ids.length) {
    if (!upsert) return { matchedCount: 0, modifiedCount: 0, ids: [] };
    const base = { ...equalityFields(Model, filter), ...setOnInsert, ...set };
    for (const [k, v] of Object.entries(addToSet)) base[k] = [v];
    try { const d = await new Model(base).save(); return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1, ids: [intId(d._id)] }; }
    catch (e) { if (e.code === 11000) return runUpdate(Model, filter, update, { upsert: false, many }); throw e; }
  }
  const sets = []; const params = [];
  for (const [f, v] of Object.entries(vals)) { const spec = Model.fields[f]; params.push(toDb(spec, v, f)); sets.push(`${qi(Model.colOf(f))}=$${params.length}${spec.t === 'json' ? '::jsonb' : ''}`); }
  for (const [f, v] of Object.entries(addToSet)) {
    const spec = Model.fields[f]; if (!spec || !spec.arr) throw new Error(`$addToSet needs a list field (${f})`);
    const c = qi(Model.colOf(f)); params.push(JSON.stringify([String(v && v._id ? v._id : v)]));
    sets.push(`${c}=CASE WHEN ${c} @> $${params.length}::jsonb THEN ${c} ELSE ${c} || $${params.length}::jsonb END`);
  }
  if (sets.length) { params.push(ids); await sql(`UPDATE ${qi(Model.table)} SET ${sets.join(',')} WHERE id = ANY($${params.length}::int[])`, params); }
  return { matchedCount: ids.length, modifiedCount: ids.length, ids };
}

/* ------------------------------ queries ------------------------------ */
const normalizePop = (path, select) => {
  const list = Array.isArray(path) ? path : [path];
  return list.map((p) => (typeof p === 'string' ? { path: p, select } : { path: p.path, select: p.select, populate: p.populate ? normalizePop(p.populate) : undefined }));
};
function parseSelect(Model, sel) {
  const toks = String(sel || '').split(/\s+/).filter(Boolean);
  if (!toks.length) return { fields: Model.names.filter((f) => Model.fields[f].select !== false) };
  const plus = toks.filter((t) => t[0] === '+').map((t) => t.slice(1));
  const minus = toks.filter((t) => t[0] === '-').map((t) => t.slice(1));
  const incl = toks.filter((t) => t[0] !== '+' && t[0] !== '-');
  let fields;
  if (incl.length) fields = incl.filter((f) => f !== '_id' && Model.fields[f]).concat(plus);
  else fields = Model.names.filter((f) => (Model.fields[f].select !== false || plus.includes(f)) && !minus.includes(f));
  return { fields: [...new Set(fields)] };
}

class Query {
  constructor(Model, kind, filter = {}, extra = null) { this.Model = Model; this.kind = kind; this.filter = filter; this.extra = extra; this._sort = null; this._limit = null; this._skip = null; this._lean = false; this._select = null; this._pops = []; }
  sort(s) { this._sort = s; return this; }
  limit(n) { this._limit = n; return this; }
  skip(n) { this._skip = n; return this; }
  lean() { this._lean = true; return this; }
  select(s) { this._select = s; return this; }
  populate(path, select) { this._pops.push(...normalizePop(path, select)); return this; }
  exec() { return this.run(); }
  then(a, b) { return this.run().then(a, b); }
  catch(b) { return this.run().catch(b); }

  async run() {
    const { Model } = this;
    switch (this.kind) {
      case 'null': return null;
      case 'count': { const p = []; const w = where(Model, this.filter, p); const r = await sql(`SELECT count(*)::int AS n FROM ${qi(Model.table)}${w ? ' WHERE ' + w : ''}`, p); return r.rows[0].n; }
      case 'exists': { const p = []; const w = where(Model, this.filter, p); const r = await sql(`SELECT id FROM ${qi(Model.table)}${w ? ' WHERE ' + w : ''} LIMIT 1`, p); return r.rows[0] ? { _id: String(r.rows[0].id) } : null; }
      case 'fou': {
        const { update, o } = this.extra;
        const res = await runUpdate(Model, this.filter, update, { upsert: !!o.upsert, many: false });
        if (o.new === false && !res.ids.length) return null;
        if (!res.ids.length) return null;
        const q = new Query(Model, 'findOne', { _id: String(res.ids[0]) }); q._lean = this._lean; q._select = this._select; q._pops = this._pops;
        return q.run();
      }
      default: return this.fetch();
    }
  }
  async fetch() {
    const { Model } = this; const params = [];
    const w = where(Model, this.filter, params);
    const sel = parseSelect(Model, this._select);
    const fields = sel.fields;
    const cols = ['id', ...fields.map((f) => Model.colOf(f))].map((c) => `${qi(Model.table)}.${qi(c)}`).join(',');
    let order = '';
    if (this._sort && typeof this._sort === 'object') {
      const o = Object.entries(this._sort).filter(([f]) => f === '_id' || Model.fields[f]).map(([f, d]) => `${qi(Model.table)}.${qi(f === '_id' ? 'id' : Model.colOf(f))} ${Number(d) < 0 || d === 'desc' ? 'DESC' : 'ASC'}`);
      if (o.length) order = ' ORDER BY ' + o.join(', ');
    } else if (typeof this._sort === 'string') {
      const o = this._sort.split(/\s+/).filter(Boolean).map((t) => { const d = t[0] === '-'; const f = d ? t.slice(1) : t; return (f === '_id' || Model.fields[f]) ? `${qi(Model.table)}.${qi(f === '_id' ? 'id' : Model.colOf(f))} ${d ? 'DESC' : 'ASC'}` : null; }).filter(Boolean);
      if (o.length) order = ' ORDER BY ' + o.join(', ');
    }
    const lim = this.kind === 'findOne' ? 1 : this._limit;
    const text = `SELECT ${cols} FROM ${qi(Model.table)}${w ? ' WHERE ' + w : ''}${order}${lim ? ' LIMIT ' + Number(lim) : ''}${this._skip ? ' OFFSET ' + Number(this._skip) : ''}`;
    const r = await sql(text, params);
    const docs = r.rows.map((row) => build(Model, row, fields, this._lean));
    if (this._pops.length) await populateDocs(Model, docs, this._pops, this._lean);
    return this.kind === 'findOne' ? (docs[0] || null) : docs;
  }
}
function build(Model, row, fields, lean) {
  const doc = lean ? { _id: String(row.id) } : Object.create(Model.docProto);
  if (!lean) { Object.defineProperty(doc, '_loaded', { value: new Set(fields), writable: true, enumerable: false }); doc._id = String(row.id); }
  for (const f of fields) doc[f] = fromDb(Model.fields[f], row[Model.colOf(f)]);
  return doc;
}

async function populateDocs(Model, docs, pops, lean) {
  for (const pop of pops) {
    const spec = Model.fields[pop.path];
    if (!spec) { if (STRICT()) throw new Error(`Cannot populate unknown path ${pop.path} on ${Model.modelName}`); continue; }
    const Target = registry[spec.ref || (spec.arr && spec.of)];
    if (!Target) { if (STRICT()) throw new Error(`Path ${pop.path} on ${Model.modelName} is not a reference`); continue; }
    const ids = new Set();
    for (const d of docs) { const v = d[pop.path]; if (Array.isArray(v)) v.forEach((x) => x && ids.add(asStrId(x))); else if (v) ids.add(asStrId(v)); }
    const idList = [...ids].filter(Boolean);
    let byId = new Map();
    if (idList.length) {
      const q = Target.find({ _id: { $in: idList } }); q._lean = lean; q._select = pop.select ? String(pop.select) : null;
      if (pop.populate) q._pops = pop.populate;
      (await q.run()).forEach((t) => byId.set(String(t._id), t));
    }
    for (const d of docs) {
      const v = d[pop.path];
      if (Array.isArray(v)) d[pop.path] = v.map((x) => byId.get(String(asStrId(x)))).filter(Boolean);
      else if (v) d[pop.path] = byId.get(String(asStrId(v))) || null;
    }
  }
}

/* ------------------------------ schema ------------------------------ */
async function ensureSchema() {
  const models = Object.values(registry);
  const stmts = [];
  for (const M of models) {
    const defs = ['id SERIAL PRIMARY KEY'];
    for (const f of M.names) {
      const s = M.fields[f];
      let d = `${qi(M.colOf(f))} ${PGTYPE[s.t]}`;
      if (s.t === 'json') d += ` NOT NULL DEFAULT ${s.arr ? `'[]'` : `'null'`}::jsonb`;
      else if (s.required && s.def !== undefined && typeof s.def !== 'function') d += ' NOT NULL';
      defs.push(d);
    }
    stmts.push(`CREATE TABLE IF NOT EXISTS ${qi(M.table)} (${defs.join(', ')})`);
    for (const f of M.names) { const s = M.fields[f]; stmts.push(`ALTER TABLE ${qi(M.table)} ADD COLUMN IF NOT EXISTS ${qi(M.colOf(f))} ${PGTYPE[s.t]}${s.t === 'json' ? ` NOT NULL DEFAULT ${s.arr ? `'[]'` : `'null'`}::jsonb` : ''}`); }
  }
  for (const M of models) {
    for (const f of M.names) {
      const s = M.fields[f];
      if (s.t === 'ref') {
        const T2 = registry[s.ref]; const name = `fk_${M.table}_${M.colOf(f)}`;
        stmts.push(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='${name}') THEN ALTER TABLE ${qi(M.table)} ADD CONSTRAINT ${qi(name)} FOREIGN KEY (${qi(M.colOf(f))}) REFERENCES ${qi(T2.table)}(id) ON DELETE ${s.required ? 'CASCADE' : 'SET NULL'} DEFERRABLE INITIALLY IMMEDIATE; END IF; END $$`);
        stmts.push(`CREATE INDEX IF NOT EXISTS ${qi(`ix_${M.table}_${M.colOf(f)}`)} ON ${qi(M.table)} (${qi(M.colOf(f))})`);
      }
      if (s.unique) stmts.push(`CREATE UNIQUE INDEX IF NOT EXISTS ${qi(`ux_${M.table}_${M.colOf(f)}`)} ON ${qi(M.table)} (${qi(M.colOf(f))})`);
      if (s.index && s.t !== 'ref') stmts.push(`CREATE INDEX IF NOT EXISTS ${qi(`ix_${M.table}_${M.colOf(f)}`)} ON ${qi(M.table)} (${qi(M.colOf(f))})`);
    }
    for (const u of M.opts.unique || []) {
      const exprs = u.map((f) => (M.fields[f].t === 'ref' && !M.fields[f].required ? `COALESCE(${qi(M.colOf(f))},0)` : qi(M.colOf(f))));
      stmts.push(`CREATE UNIQUE INDEX IF NOT EXISTS ${qi(`ux_${M.table}_${u.map((f) => M.colOf(f)).join('_')}`)} ON ${qi(M.table)} (${exprs.join(', ')})`);
    }
    for (const ix of M.opts.indexes || []) stmts.push(`CREATE INDEX IF NOT EXISTS ${qi(`ix_${M.table}_${ix.map((f) => M.colOf(f)).join('_')}`)} ON ${qi(M.table)} (${ix.map((f) => qi(M.colOf(f))).join(', ')})`);
  }
  await transaction(async () => {
    await sql('SELECT pg_advisory_xact_lock(727273)');
    for (const s of stmts) await sql(s);
  });
}

module.exports = { define, T, sql, transaction, ensureSchema, getPool, closePool, registry, dbUrl, maskUrl, intId, asStrId };
