/* End-to-end test of the whole workflow against a real PostgreSQL database.
   Run:  DATABASE_URL=postgres://user:pass@localhost:5432/invigilation_test npm test  */
process.env.ORM_STRICT = '1';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
process.env.CRON_SECRET = 'cron-test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || 'postgres://ddu:ddu@localhost:5432/invigilation_test';
const test = require('node:test'); const assert = require('node:assert/strict');
const http = require('http');
const { sql, closePool, ensureSchema } = require('../src/db/orm');
const M = require('../src/models');
const app = require('../src/app');

let base; let server;
const call = async (method, path, body, token) => {
  const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await r.json(); } catch { /* none */ }
  return { status: r.status, data };
};
const ok = (r, msg) => assert.ok(r.status >= 200 && r.status < 300, `${msg || ''} -> HTTP ${r.status} ${JSON.stringify(r.data)}`);

test.before(async () => {
  await ensureSchema();
  await sql(`TRUNCATE ${Object.values(M).map((m) => `"${m.table}"`).join(', ')} RESTART IDENTITY CASCADE`);
  server = http.createServer(app); await new Promise((r) => server.listen(0, r)); base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { server.close(); await closePool(); });

const S = {};
test('health and first-time setup', async () => {
  const h = await call('GET', '/api/health'); assert.equal(h.data.ok, true);
  const st = await call('GET', '/api/auth/setup-status'); assert.equal(st.data.needsSetup, true);
  const bad = await call('POST', '/api/auth/setup', { email: 'x', password: 'short' }); assert.equal(bad.status, 400);
  const r = await call('POST', '/api/auth/setup', { name: 'Admin One', email: 'Admin@Test.et', password: 'Admin#12345', deptName: 'Information Technology', deptCode: 'IT' });
  ok(r, 'setup'); S.admin = r.data.token;
  assert.equal((await call('POST', '/api/auth/setup', { email: 'a@b.et', password: 'Admin#12345' })).status, 403);
  const l = await call('POST', '/api/auth/login', { email: 'admin@test.et', password: 'Admin#12345' }); ok(l, 'login'); S.admin = l.data.token;
  assert.equal((await call('POST', '/api/auth/login', { email: 'admin@test.et', password: 'wrong' })).status, 401);
});

test('departments, users and roles', async () => {
  const deps = await call('GET', '/api/departments', null, S.admin); ok(deps, 'departments'); S.dept = deps.data[0]._id; assert.equal(typeof S.dept, 'string');
  const d2 = await call('POST', '/api/departments', { name: 'Computer Science', code: 'cs' }, S.admin); ok(d2, 'dept2'); assert.equal(d2.data.code, 'CS');
  const dup = await call('POST', '/api/departments', { name: 'Computer Science', code: 'CS2' }, S.admin); assert.equal(dup.status, 400); assert.match(dup.data.message, /already exists/);
  const head = await call('POST', '/api/auth/users', { name: 'Mulugeta Bekele', email: 'head@test.et', password: 'Head#12345', role: 'head', dept: S.dept }, S.admin); ok(head, 'head');
  const co = await call('POST', '/api/auth/users', { name: 'Hana Tesfaye', email: 'coord@test.et', password: 'Coord#12345', role: 'coordinator', dept: S.dept }, S.admin); ok(co, 'coord');
  S.head = (await call('POST', '/api/auth/login', { email: 'head@test.et', password: 'Head#12345' })).data;
  S.coord = (await call('POST', '/api/auth/login', { email: 'coord@test.et', password: 'Coord#12345' })).data;
  assert.equal(S.head.user.mustChangePassword, true); assert.equal(S.coord.user.dept.code, 'IT');
  const users = await call('GET', '/api/auth/users', null, S.admin); ok(users, 'users'); assert.ok(users.data.length >= 3);
});

test('staff upload creates an account for every person automatically', async () => {
  const rows = [
    { name: 'Abebe Kebede', staffId: 'DDU/STF/2101', email: 'abebe@ddu.edu.et', maxLoad: 3 },
    { name: 'Meron Alemu', staffId: 'DDU/STF/2102' },
    { name: 'Samuel Bekele', staffId: 'DDU/STF/2103', email: 'abebe@ddu.edu.et' },   // email already used -> falls back
    { name: 'Dawit Girma', staffId: 'DDU/STF/2104' }, { name: 'Selam Tadesse', staffId: 'DDU/STF/2105' }, { name: '', staffId: 'X' },
    { name: 'Dup Person', staffId: 'DDU/STF/2101' },
  ];
  const r = await call('POST', '/api/invigilators/import?department=' + S.dept, { rows }, S.admin); ok(r, 'import');
  assert.equal(r.data.imported, 5); assert.equal(r.data.loginsCreated, 5); assert.equal(r.data.errors.length, 2); assert.equal(r.data.defaultPassword, 'invig@123');
  const staff = await call('GET', '/api/invigilators', null, S.coord.token); ok(staff, 'staff list'); S.staff = staff.data; assert.equal(staff.data.length, 5);
  const login = await call('POST', '/api/auth/login', { email: 'abebe@ddu.edu.et', password: 'invig@123' }); ok(login, 'invigilator login');
  assert.equal(login.data.user.role, 'invigilator'); assert.equal(login.data.user.mustChangePassword, true); S.inv1 = login.data;
  const fallback = await call('POST', '/api/auth/login', { email: 'ddu.stf.2102@ddu.edu.et', password: 'invig@123' }); ok(fallback, 'generated email login');
  const single = await call('POST', '/api/invigilators?department=' + S.dept, { name: 'Yonas Mulugeta', staffId: 'DDU/STF/2106', email: 'yonas@ddu.edu.et' }, S.admin); ok(single, 'single'); assert.equal(single.data.loginCreated, true);
});

test('invigilator name comes from the staff record', async () => {
  const id = S.staff.find((s) => s.staffId === 'DDU/STF/2101')._id;
  const u = await call('PUT', '/api/invigilators/' + id, { name: 'Abebe Kebede Tola' }, S.admin); ok(u, 'rename staff');
  const me = await call('GET', '/api/auth/me', null, S.inv1.token); ok(me, 'me'); assert.equal(me.data.name, 'Abebe Kebede Tola');
  const users = await call('GET', '/api/auth/users', null, S.admin); const row = users.data.find((x) => x.email === 'abebe@ddu.edu.et');
  const ren = await call('PUT', '/api/auth/users/' + row.id, { name: 'Hacked Name' }, S.admin); ok(ren, 'rename via users');
  const me2 = await call('GET', '/api/auth/me', null, S.inv1.token); assert.equal(me2.data.name, 'Abebe Kebede Tola');
});

test('create missing logins for staff that have none', async () => {
  await M.Invigilator.create({ name: 'No Login Yet', staffId: 'DDU/STF/9999', dept: S.dept });
  const r = await call('POST', '/api/invigilators/sync-logins?department=' + S.dept, {}, S.admin); ok(r, 'sync');
  assert.equal(r.data.created, 1);
  const again = await call('POST', '/api/invigilators/sync-logins?department=' + S.dept, {}, S.admin); assert.equal(again.data.created, 0);
});

test('exams, assignment, approval and publication workflow', async () => {
  const ex = await call('POST', '/api/exams', { courseCode: 'cs101', courseTitle: 'Intro', date: '2027-02-10', startTime: '09:00', endTime: '11:00', venue: 'B1', examType: 'Final', requiredInvigilators: 2, }, S.coord.token);
  ok(ex, 'exam'); assert.equal(ex.data.courseCode, 'CS101'); S.exam = ex.data;
  const ex2 = await call('POST', '/api/exams', { courseCode: 'CS102', date: '2027-02-10', startTime: '10:00', endTime: '12:00', venue: 'B2', examType: 'Final' }, S.coord.token); ok(ex2, 'exam2');
  const bad = await call('POST', '/api/exams', { courseCode: 'CS103', date: '2027-02-10' }, S.coord.token); assert.equal(bad.status, 400);
  const auto = await call('POST', '/api/assignments/auto', { }, S.coord.token); ok(auto, 'auto-assign');
  const list = await call('GET', '/api/assignments', null, S.coord.token); ok(list, 'assignments'); assert.ok(list.data.length >= 2, 'auto assigned');
  const manual = await call('POST', '/api/assignments', { examId: S.exam._id, invigilatorId: S.staff[0]._id }, S.coord.token);
  assert.ok([200, 201, 400, 409].includes(manual.status), JSON.stringify(manual.data));
  const stats = await call('GET', '/api/stats/summary', null, S.coord.token); ok(stats, 'stats');
  const plans = await call('GET', '/api/plans', null, S.coord.token); ok(plans, 'plans'); S.plan = plans.data[0];
  assert.equal(S.plan.status, 'Draft');
  assert.equal((await call('POST', `/api/plans/${S.plan._id}/publish`, {}, S.coord.token)).status >= 400, true);   // not approved yet
  ok(await call('POST', `/api/plans/${S.plan._id}/submit`, {}, S.coord.token), 'submit');
  assert.equal((await call('POST', `/api/plans/${S.plan._id}/approve`, {}, S.coord.token)).status, 403);        // coordinator cannot approve
  const rej = await call('POST', `/api/plans/${S.plan._id}/reject`, { comment: 'fix clash' }, S.head.token); ok(rej, 'reject');
  ok(await call('POST', `/api/plans/${S.plan._id}/reopen`, {}, S.coord.token), 'reopen');
  ok(await call('POST', `/api/plans/${S.plan._id}/submit`, {}, S.coord.token), 'resubmit');
  ok(await call('POST', `/api/plans/${S.plan._id}/approve`, {}, S.head.token), 'approve');
  const mineBefore = await call('GET', '/api/assignments/mine', null, S.inv1.token); ok(mineBefore, 'mine before'); assert.equal(mineBefore.data.length, 0);
  const pub = await call('POST', `/api/plans/${S.plan._id}/publish`, {}, S.coord.token); ok(pub, 'publish');
});

test('invigilator sees duties after publication and can act on them', async () => {
  const all = await call('GET', '/api/assignments', null, S.coord.token);
  const inv = all.data.find((a) => a.invigilator && a.invigilator.name);
  const user = await M.User.findOne({ invigilator: inv.invigilator._id });
  const lg = await call('POST', '/api/auth/login', { email: user.email, password: 'invig@123' }); ok(lg, 'invigilator login');
  const mine = await call('GET', '/api/assignments/mine', null, lg.data.token); ok(mine, 'mine'); assert.ok(mine.data.length >= 1);
  const a = mine.data[0];
  ok(await call('PATCH', `/api/assignments/${a._id}/confirm`, {}, lg.data.token), 'confirm');
  ok(await call('PATCH', `/api/assignments/${a._id}/checkin`, {}, lg.data.token), 'checkin');
  const cant = await call('POST', '/api/requests', { assignmentId: a._id, category: 'Illness', reason: 'I am sick today' }, lg.data.token); ok(cant, 'cannot attend');
  const reqs = await call('GET', '/api/requests', null, S.coord.token); ok(reqs, 'requests'); assert.equal(reqs.data.length, 1);
  const cand = await call('GET', `/api/requests/${reqs.data[0]._id}/candidates`, null, S.coord.token); ok(cand, 'candidates');
  const notes = await call('GET', '/api/notifications', null, S.coord.token); ok(notes, 'notifications');
  const myNotes = await call('GET', '/api/notifications', null, lg.data.token); ok(myNotes, 'invigilator notifications');
  const dr = await call('POST', '/api/duty-reports', { assignmentId: a._id, studentsPresent: 40, studentsAbsent: 2, booklets: 40 }, lg.data.token);
  assert.ok(dr.status < 500, JSON.stringify(dr.data));
});

test('reports, audit, backup and restore', async () => {
  for (const p of ['/api/audit', '/api/history', '/api/system-report', '/api/workload', '/api/brief', '/api/calendar', '/api/periods', '/api/rooms', '/api/courses', '/api/config']) {
    const r = await call('GET', p, null, S.admin);
    assert.ok(r.status < 500, `${p} -> ${r.status} ${JSON.stringify(r.data)}`);
  }
  const bk = await call('GET', '/api/backup', null, S.admin); ok(bk, 'backup'); assert.ok(bk.data.collections.exams.length >= 2);
  const before = (await call('GET', '/api/exams', null, S.coord.token)).data.length;
  const rs = await call('POST', '/api/backup/restore', { confirm: 'RESTORE', data: bk.data }, S.admin); ok(rs, 'restore');
  const lg = await call('POST', '/api/auth/login', { email: 'admin@test.et', password: 'Admin#12345' }); ok(lg, 'login after restore');
  assert.equal((await call('GET', '/api/exams', null, S.coord.token)).data.length, before);
  const inv = await call('POST', '/api/auth/login', { email: 'abebe@ddu.edu.et', password: 'invig@123' }); ok(inv, 'invigilator after restore');
  const again = await call('POST', '/api/exams', { courseCode: 'CS200', date: '2027-03-01', startTime: '09:00', endTime: '11:00', examType: 'Final' }, (await call('POST', '/api/auth/login', { email: 'coord@test.et', password: 'Coord#12345' })).data.token);
  ok(again, 'insert after restore (sequences)');
});

test('sample data loader and cron job run without errors', async () => {
  const lg = (await call('POST', '/api/auth/login', { email: 'coord@test.et', password: 'Coord#12345' })).data.token;
  const sm = await call('POST', '/api/sample', {}, lg); assert.ok(sm.status < 500, JSON.stringify(sm.data));
  const cr = await call('GET', '/api/cron/daily', null, 'cron-test'); assert.ok(cr.status < 500, JSON.stringify(cr.data));
});

test('every other module works on PostgreSQL (CRUD, imports, reports, evidence, absences, feedback, incidents)', async () => {
  const A = S.admin; const C = S.coord.token; const H = S.head.token;
  const no5xx = async (m, p, b, t) => { const r = await call(m, p, b, t); assert.ok(r.status < 500, `${m} ${p} -> ${r.status} ${JSON.stringify(r.data)}`); return r; };
  /* courses, rooms, calendar */
  const crs = await no5xx('POST', '/api/courses?department=' + S.dept, { code: 'cs300', title: 'Databases', creditHours: 4 }, A); ok(crs, 'course'); assert.equal(crs.data.code, 'CS300');
  ok(await no5xx('PUT', '/api/courses/' + crs.data._id, { title: 'Database Systems' }, A), 'course update');
  ok(await no5xx('POST', '/api/courses/import?department=' + S.dept, { rows: [{ code: 'CS301', title: 'Networks' }, { code: 'CS300', title: 'dup' }] }, A), 'course import');
  assert.equal((await no5xx('GET', '/api/courses?department=' + S.dept, null, A)).data.length, 2);
  const room = await no5xx('POST', '/api/rooms?department=' + S.dept, { name: 'Lab 1', capacity: 40 }, A); ok(room, 'room');
  assert.equal((await no5xx('POST', '/api/rooms?department=' + S.dept, { name: 'Lab 1' }, A)).status, 400);   // duplicate
  ok(await no5xx('POST', '/api/rooms/import?department=' + S.dept, { rows: [{ name: 'Hall A', capacity: 200 }, { name: 'Lab 1', capacity: 50 }] }, A), 'room import');
  ok(await no5xx('PUT', '/api/rooms/' + room.data._id, { capacity: 45 }, A), 'room update');
  const per = await no5xx('POST', '/api/calendar', { academicYear: '2019 E.C', semester: 'Semester I', examPeriods: [{ type: 'Final', startDate: '2027-02-01', endDate: '2027-02-28' }], active: true }, A); ok(per, 'period');
  ok(await no5xx('PUT', '/api/calendar/' + per.data._id, { semester: 'Semester 1' }, A), 'period update');
  assert.equal((await no5xx('GET', '/api/calendar', null, C)).data.length, 1);
  /* configuration + access control */
  const cfg = await no5xx('GET', '/api/config', null, A); ok(cfg, 'config');
  ok(await no5xx('PUT', '/api/config', { assignment: { ...cfg.data.assignment, maxDutiesPerDay: 2 } }, A), 'config save');
  assert.equal((await no5xx('GET', '/api/config', null, A)).data.assignment.maxDutiesPerDay, 2);
  const perms = await no5xx('GET', '/api/config/permissions', null, A); ok(perms, 'permissions'); ok(await no5xx('PUT', '/api/config/permissions', { permissions: perms.data.permissions || {} }, A), 'permissions save');
  ok(await no5xx('GET', '/api/config/public', null, C), 'public config');
  /* exports + reports */
  for (const w of ['staff', 'courses', 'rooms', 'exams', 'assignments']) ok(await no5xx('GET', '/api/data/export/' + w, null, A), 'export ' + w);
  for (const p of ['/api/audit', '/api/audit?user=admin&text=exam&entity=exam', '/api/history', '/api/workload', '/api/system/report', '/api/brief', '/api/notifications', '/api/auth/staff', '/api/plans', '/api/missed', '/api/feedback', '/api/events', '/api/duty-reports', '/api/requests']) {
    let good = false; for (const t of [A, H, C]) { const r = await no5xx('GET', p, null, t); if (r.status < 300) { good = true; break; } }
    assert.ok(good, p + ' is not readable by any role');
  }
  /* exam cancel / reinstate */
  const exams = (await no5xx('GET', '/api/exams', null, C)).data; const e1 = exams.find((e) => e.courseCode === 'CS102');
  ok(await no5xx('POST', `/api/exams/${e1._id}/cancel`, { reason: 'Power cut' }, C), 'cancel exam');
  ok(await no5xx('POST', `/api/exams/${e1._id}/reinstate`, {}, C), 'reinstate exam');
  ok(await no5xx('PUT', `/api/exams/${e1._id}`, { venue: 'New hall' }, C), 'update exam');
  /* evidence (a 1x1 PNG) + invigilator flows */
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const inv = S.inv1.token;
  const up = await no5xx('POST', '/api/evidence', { filename: 'note.png', mimeType: 'image/png', data: png }, inv); ok(up, 'upload');
  const dl = await fetch(`${base}/api/evidence/${up.data._id}`, { headers: { Authorization: 'Bearer ' + inv } }); assert.equal(dl.status, 200); assert.equal((await dl.arrayBuffer()).byteLength > 20, true);
  assert.equal((await call('POST', '/api/evidence', { filename: 'x.png', mimeType: 'image/png', data: Buffer.from('not a png').toString('base64') }, inv)).status, 400);
  const fb = await no5xx('POST', '/api/feedback', { message: 'The room was too hot', category: 'Issue' }, inv); ok(fb, 'feedback');
  const fbList = await no5xx('GET', '/api/feedback', null, C); ok(fbList, 'feedback list'); assert.equal(fbList.data.length, 1);
  ok(await no5xx('PUT', `/api/feedback/${fbList.data[0]._id}/reply`, { reply: 'Thank you' }, C), 'feedback reply');
  assert.equal((await no5xx('GET', '/api/feedback/mine', null, inv)).data[0].reply, 'Thank you');
  const ev = await no5xx('POST', '/api/events', { description: 'Late start by 20 minutes', type: 'Late start', severity: 'High', examId: S.exam._id, evidence: [up.data._id] }, C); ok(ev, 'event');
  ok(await no5xx('PUT', `/api/events/${ev.data._id}/respond`, { status: 'Resolved', response: 'Noted' }, H), 'event respond');
  /* absence workflow */
  const asg = (await no5xx('GET', '/api/assignments', null, C)).data;
  const target = asg[0];
  const miss = await no5xx('POST', '/api/missed', { assignmentId: target._id, note: 'Did not show up' }, C); ok(miss, 'record absence');
  const u = await M.User.findOne({ invigilator: target.invigilator._id }); const lg = await call('POST', '/api/auth/login', { email: u.email, password: 'invig@123' });
  const up2 = await no5xx('POST', '/api/evidence', { filename: 'cert.png', mimeType: 'image/png', data: png }, lg.data.token); ok(up2, 'upload 2');
  const mineMissed = await no5xx('GET', '/api/missed/mine', null, lg.data.token); ok(mineMissed, 'my absences'); assert.equal(mineMissed.data.length, 1);
  ok(await no5xx('POST', `/api/missed/${miss.data._id}/excuse`, { text: 'I was ill and have a certificate', category: 'Illness', evidence: [up2.data._id] }, lg.data.token), 'excuse');
  ok(await no5xx('PUT', `/api/missed/${miss.data._id}/action`, { actionTaken: 'Warning letter', verdict: 'Not excused' }, H), 'measure');
  assert.equal((await no5xx('GET', '/api/missed', null, H)).data.length, 1);
  /* replacement flow: invigilator cannot attend -> coordinator replaces */
  const second = asg.find((a) => String(a.invigilator._id) !== String(target.invigilator._id) && a.exam && a.exam.status !== 'Cancelled');
  const u2 = await M.User.findOne({ invigilator: second.invigilator._id }); const lg2 = await call('POST', '/api/auth/login', { email: u2.email, password: 'invig@123' });
  const rq = await no5xx('POST', '/api/requests', { assignmentId: second._id, category: 'Other', reason: 'Family matter to attend' }, lg2.data.token);
  if (rq.status < 300) {
    const cands = await no5xx('GET', `/api/requests/${rq.data._id}/candidates`, null, C); ok(cands, 'candidates');
    const pick = (cands.data.candidates || cands.data)[0];
    if (pick) ok(await no5xx('POST', `/api/requests/${rq.data._id}/replace`, { invigilatorId: pick._id || pick.id }, C), 'replace');
    else ok(await no5xx('POST', `/api/requests/${rq.data._id}/reject`, { note: 'no' }, C), 'reject');
  }
  const att = await no5xx('GET', '/api/reports/attendance', null, H); ok(att, 'attendance report'); assert.ok(att.data.rows.length >= 1); assert.ok('present' in att.data.summary);
  ok(await no5xx('GET', '/api/reports/attendance?type=Final&from=2027-01-01', null, C), 'attendance filters');
  /* notifications: mark all read */
  const nts = await no5xx('GET', '/api/notifications', null, C); ok(nts, 'notes');
  ok(await no5xx('POST', '/api/notifications/read', { all: true }, C), 'mark read');
  /* telegram + brief + staff delete + user delete */
  ok(await no5xx('GET', '/api/telegram/settings', null, H), 'tg settings');
  ok(await no5xx('PUT', '/api/telegram/settings', { chatId: '123' }, A), 'tg save');
  const staff = (await no5xx('GET', '/api/invigilators', null, C)).data; const victim = staff.find((s) => s.staffId === 'DDU/STF/9999');
  ok(await no5xx('DELETE', '/api/invigilators/' + victim._id, null, A), 'delete staff');
  assert.equal(await M.User.exists({ invigilator: victim._id }), null);
  const users = (await no5xx('GET', '/api/auth/users', null, A)).data; const du = users.find((x) => x.email === 'ddu.stf.2105@ddu.edu.et');
  ok(await no5xx('DELETE', '/api/auth/users/' + du.id, null, A), 'delete user');
  ok(await no5xx('PUT', '/api/auth/password', { currentPassword: 'Coord#12345', newPassword: 'Coord#99999' }, C), 'change password');
  ok(await call('POST', '/api/auth/login', { email: 'coord@test.et', password: 'Coord#99999' }), 'login new password');
  /* departments: update and delete */
  const d2 = (await no5xx('GET', '/api/departments', null, A)).data.find((d) => d.code === 'CS');
  ok(await no5xx('PUT', '/api/departments/' + d2._id, { school: 'School of Computing' }, A), 'dept update');
  ok(await no5xx('DELETE', '/api/departments/' + d2._id, null, A), 'dept delete');
});
