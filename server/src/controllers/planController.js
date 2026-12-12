const AssignmentPlan = require('../models/AssignmentPlan');
const Exam = require('../models/Exam');
const svc = require('../services/planService');
const { scope, assertSameDept } = require('../utils/scope');

const populate = (q) => q.populate('submittedBy', 'name').populate('decidedBy', 'name').populate('publishedBy', 'name').populate('dept', 'name code');

/* GET /api/plans - plans of the department with their progress figures */
exports.list = async (req, res, next) => {
  try {
    const plans = await populate(AssignmentPlan.find(scope(req)).sort({ createdAt: -1 })).lean();
    const withExams = [];
    for (const p of plans) {
      if (!(await Exam.exists({ plan: p._id }))) continue;           // hide empty plans
      const s = await svc.summarize({ ...p, dept: p.dept && p.dept._id });
      withExams.push({ ...p, summary: { exams: s.exams, cancelled: s.cancelled, positions: s.positions, covered: s.covered, uncovered: s.uncovered,
        assignments: s.assignments, conflicts: s.conflicts } });
    }
    res.json(withExams);
  } catch (e) { next(e); }
};

/* GET /api/plans/:id - full detail for the reviewer: exams, conflicts, workload */
exports.get = async (req, res, next) => {
  try {
    const plan = await populate(AssignmentPlan.findById(req.params.id)).lean();
    if (!plan) return res.status(404).json({ message: 'Plan not found' });
    assertSameDept(req, { dept: plan.dept && plan.dept._id }, 'plan');
    const summary = await svc.summarize({ ...plan, dept: plan.dept._id });
    const exams = await Exam.find({ plan: plan._id }).sort({ date: 1, startTime: 1 }).lean();
    res.json({ ...plan, summary, exams });
  } catch (e) { next(e); }
};

const wrap = (fn) => async (req, res, next) => {
  try {
    const plan = await AssignmentPlan.findById(req.params.id).lean();
    if (!plan) return res.status(404).json({ message: 'Plan not found' });
    assertSameDept(req, plan, 'plan');
    const out = await fn(req);
    res.json(out.plan ? { ...out.plan.toObject(), notified: out.notified } : out.toObject());
  } catch (e) { next(e); }
};

exports.submit = wrap((req) => svc.submit(req.params.id, req.user));
exports.approve = wrap((req) => svc.decide(req.params.id, req.user, 'Approved', req.body.comment));
exports.reject = wrap((req) => svc.decide(req.params.id, req.user, 'Rejected', req.body.comment));
exports.requestChanges = wrap((req) => svc.decide(req.params.id, req.user, 'ModificationRequested', req.body.comment));
exports.publish = wrap((req) => svc.publish(req.params.id, req.user));
exports.reopen = wrap((req) => svc.reopen(req.params.id, req.user));
