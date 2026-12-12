/* Invigilation plan = (department, exam type, period).  Approval workflow + edit locks. */
const AssignmentPlan = require('../models/AssignmentPlan');
const Exam = require('../models/Exam');
const Assignment = require('../models/Assignment');
const User = require('../models/User');
const { getConfig } = require('./configService');
const { detectConflicts, workload } = require('./conflictService');
const { toDepartment, toInvigilator, examLine } = require('../utils/notify');

const fail = (status, message) => { const e = new Error(message); e.status = status; return e; };

/* find or create the plan an exam belongs to */
async function ensurePlan(dept, examType, period = '') {
  return AssignmentPlan.findOneAndUpdate(
    { dept, examType, period: period || '' },
    { $setOnInsert: { dept, examType, period: period || '', status: 'Draft' } },
    { upsert: true, new: true, setDefaultsOnInsert: true });
}

/* make sure an exam has a plan (called when exams are created / imported) */
async function attachPlan(examDoc) {
  if (!examDoc.dept) return examDoc;
  const plan = await ensurePlan(examDoc.dept, examDoc.examType, examDoc.period);
  examDoc.plan = plan._id;
  return examDoc;
}

/* editing assignments / exams of a plan under review or waiting for publication is blocked */
async function assertEditable(examOrPlanId, { isExam = true } = {}) {
  let plan = null;
  if (isExam) {
    const ex = await Exam.findById(examOrPlanId).select('plan').lean();
    if (ex && ex.plan) plan = await AssignmentPlan.findById(ex.plan).lean();
  } else plan = await AssignmentPlan.findById(examOrPlanId).lean();
  if (!plan) return null;
  if (plan.status === 'Pending') throw fail(409, `This plan (${plan.examType}${plan.period ? ' - ' + plan.period : ''}) is waiting for the Department Head's decision and is locked. Ask the Department Head to reject it or request a modification first.`);
  if (plan.status === 'Approved') throw fail(409, `This plan (${plan.examType}) is APPROVED. Publish it, or re-open it as a draft before changing assignments.`);
  return plan;
}

const lockedPlanIds = async (dept) => (await AssignmentPlan.find({ ...(dept ? { dept } : {}), status: { $in: ['Pending', 'Approved'] } }).select('_id').lean()).map((p) => p._id);

async function summarize(plan) {
  const exams = await Exam.find({ plan: plan._id }).lean();
  const live = exams.filter((e) => e.status !== 'Cancelled');
  const asg = await Assignment.find({ exam: { $in: exams.map((e) => e._id) } }).lean();
  const need = live.reduce((s, e) => s + (e.requiredInvigilators || 1), 0);
  const covered = live.reduce((s, e) => s + Math.min(asg.filter((a) => String(a.exam) === String(e._id) && a.status !== 'Declined').length, e.requiredInvigilators || 1), 0);
  const conflicts = await detectConflicts(plan.dept);
  const w = await workload(plan.dept, (e) => String(e.plan) === String(plan._id));
  return { exams: live.length, cancelled: exams.length - live.length, positions: need, covered, uncovered: need - covered,
    assignments: asg.length, conflicts: conflicts.length, conflictList: conflicts.slice(0, 20), workload: w };
}

const note = (plan, user, action, comment = '') => plan.history.push({ at: new Date(), by: user.name || '', role: user.role, action, comment });

async function load(id) {
  const plan = await AssignmentPlan.findById(id);
  if (!plan) throw fail(404, 'Plan not found');
  return plan;
}

/* coordinator -> head */
async function submit(id, user) {
  const plan = await load(id);
  if (!['Draft', 'Rejected'].includes(plan.status)) throw fail(400, `A ${plan.status} plan cannot be submitted`);
  const s = await summarize(plan);
  if (s.exams === 0) throw fail(400, 'The plan has no exams');
  if (s.assignments === 0) throw fail(400, 'Assign invigilators before submitting for approval');
  if (s.conflicts > 0) throw fail(400, `${s.conflicts} scheduling conflict(s) must be fixed before submitting`);
  plan.status = 'Pending'; plan.submittedBy = user.id; plan.submittedAt = new Date(); plan.decisionKind = ''; plan.decisionComment = '';
  note(plan, user, 'Submitted for approval'); await plan.save();
  await toDepartment({ dept: plan.dept, audience: 'head', type: 'decision', urgent: true, link: 'approvals',
    title: `Plan waiting for your approval: ${plan.examType}${plan.period ? ' - ' + plan.period : ''}`,
    body: `${user.name} submitted the invigilation plan: ${s.exams} exam(s), ${s.covered}/${s.positions} positions covered. Open "Approvals" to review, approve or reject.`, email: true });
  return plan;
}

async function decide(id, user, kind, comment) {
  const plan = await load(id);
  if (plan.status !== 'Pending') throw fail(400, 'Only a plan that is waiting for approval can be decided');
  const text = String(comment || '').trim();
  if (kind !== 'Approved' && text.length < 3) throw fail(400, 'Please write the reason / required corrections');
  plan.decidedBy = user.id; plan.decidedAt = new Date(); plan.decisionComment = text;
  if (kind === 'Approved') { plan.status = 'Approved'; plan.decisionKind = ''; note(plan, user, 'Approved', text); }
  else { plan.status = 'Rejected'; plan.decisionKind = kind; note(plan, user, kind === 'Rejected' ? 'Rejected' : 'Requested modification', text); }
  await plan.save();
  const cfg = await getConfig();
  if (cfg.notifications.events.decisions) {
    await toDepartment({ dept: plan.dept, audience: 'staff', type: 'decision', urgent: kind !== 'Approved', link: 'approvals',
      title: `Plan ${kind === 'Approved' ? 'APPROVED' : kind === 'Rejected' ? 'REJECTED' : 'needs modification'}: ${plan.examType}${plan.period ? ' - ' + plan.period : ''}`,
      body: `${user.name}: ${text || 'Approved - you can publish it now.'}`, email: true });
  }
  return plan;
}

/* coordinator: Approved -> Published (or Draft -> Published when approval is switched off) */
async function publish(id, user) {
  const plan = await load(id);
  const cfg = await getConfig();
  const direct = !cfg.assignment.requireApproval && ['Draft', 'Rejected'].includes(plan.status);
  if (plan.status !== 'Approved' && !direct) throw fail(400, plan.status === 'Published' ? 'This plan is already published' : 'Only an approved plan can be published');
  const s = await summarize(plan);
  if (s.conflicts > 0) throw fail(400, `${s.conflicts} scheduling conflict(s) must be fixed first`);
  plan.status = 'Published'; plan.publishedBy = user.id; plan.publishedAt = new Date(); note(plan, user, 'Published'); await plan.save();

  /* tell every assigned invigilator: date, time, room */
  let told = 0;
  if (cfg.notifications.events.published) {
    const exams = await Exam.find({ plan: plan._id, status: { $ne: 'Cancelled' } }).lean();
    const asg = await Assignment.find({ exam: { $in: exams.map((e) => e._id) }, status: { $ne: 'Declined' } }).lean();
    const byInv = new Map();
    asg.forEach((a) => { const e = exams.find((x) => String(x._id) === String(a.exam)); if (e) (byInv.get(String(a.invigilator)) || byInv.set(String(a.invigilator), []).get(String(a.invigilator))).push({ a, e }); });
    for (const [invId, list] of byInv) {
      list.sort((x, y) => x.e.date.localeCompare(y.e.date) || x.e.startTime.localeCompare(y.e.startTime));
      await toInvigilator(invId, { type: 'assign', urgent: true, link: 'myexams', dept: plan.dept, examId: list[0].e._id,
        title: `Your invigilation schedule is published (${plan.examType}): ${list.length} duty(ies)`,
        body: list.slice(0, 6).map(({ a, e }) => `${e.courseCode} · ${e.date} · ${e.startTime}-${e.endTime} · ${e.venue || 'room TBA'}${a.role === 'Instructor' ? ' · in charge' : ''}`).join('\n') +
          (list.length > 6 ? `\n...and ${list.length - 6} more` : '') + '\nPlease open "My Exams" and confirm.' });
      told++;
    }
  }
  await toDepartment({ dept: plan.dept, type: 'info', link: 'plans', title: `Plan published: ${plan.examType}${plan.period ? ' - ' + plan.period : ''}`,
    body: `${user.name} published the plan. ${told} invigilator(s) were notified.`, telegram: false });
  return { plan, notified: told };
}

/* Approved / Rejected -> Draft (coordinator wants to change something again) */
async function reopen(id, user) {
  const plan = await load(id);
  if (!['Approved', 'Rejected'].includes(plan.status)) throw fail(400, `A ${plan.status} plan cannot be re-opened`);
  plan.status = 'Draft'; note(plan, user, 'Re-opened as draft'); await plan.save();
  return plan;
}

module.exports = { ensurePlan, attachPlan, assertEditable, lockedPlanIds, summarize, submit, decide, publish, reopen, note };
