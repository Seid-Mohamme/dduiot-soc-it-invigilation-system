/* Conflict detection + workload calculation for one department */
const Assignment = require('../models/Assignment');
const Invigilator = require('../models/Invigilator');
const { clash, toMin } = require('../utils/timeUtils');

/* overlapping duties of the same person (should never exist for normal use, but imports / edits can create them) */
async function detectConflicts(dept) {
  const rows = (await Assignment.find(dept ? { dept } : {}).populate('exam').populate('invigilator', 'name staffId').lean())
    .filter((a) => a.exam && a.exam.status !== 'Cancelled' && a.invigilator && a.status !== 'Declined');
  const byInv = new Map();
  rows.forEach((a) => { const k = String(a.invigilator._id); (byInv.get(k) || byInv.set(k, []).get(k)).push(a); });
  const out = [];
  for (const list of byInv.values()) {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i].exam, b = list[j].exam;
      if (clash(a.date, a.startTime, a.endTime, b.date, b.startTime, b.endTime)) {
        out.push({ invigilator: list[i].invigilator.name, staffId: list[i].invigilator.staffId, date: a.date,
          first: `${a.courseCode} ${a.startTime}-${a.endTime}`, second: `${b.courseCode} ${b.startTime}-${b.endTime}` });
      }
    }
  }
  return out;
}

/* duties per staff member + fairness figures */
async function workload(dept, examFilter = () => true) {
  const [invs, rows] = await Promise.all([
    Invigilator.find(dept ? { dept, active: true } : { active: true }).lean(),
    Assignment.find(dept ? { dept } : {}).populate('exam').lean(),
  ]);
  const live = rows.filter((a) => a.exam && a.exam.status !== 'Cancelled' && a.status !== 'Declined' && examFilter(a.exam));
  const per = invs.map((v) => {
    const mine = live.filter((a) => String(a.invigilator) === String(v._id));
    const minutes = mine.reduce((s, a) => s + (toMin(a.exam.endTime) - toMin(a.exam.startTime)), 0);
    return { _id: v._id, name: v.name, staffId: v.staffId, unit: v.department || '', duties: mine.length, hours: Math.round(minutes / 6) / 10,
      days: new Set(mine.map((a) => a.exam.date)).size, maxLoad: v.maxLoad || 4 };
  }).sort((a, b) => b.duties - a.duties || a.name.localeCompare(b.name));
  const n = per.length || 1;
  const total = per.reduce((s, p) => s + p.duties, 0);
  const avg = total / n;
  const variance = per.reduce((s, p) => s + (p.duties - avg) ** 2, 0) / n;
  const max = per.length ? Math.max(...per.map((p) => p.duties)) : 0;
  const min = per.length ? Math.min(...per.map((p) => p.duties)) : 0;
  return { staff: per, stats: { total, average: Math.round(avg * 100) / 100, min, max, spread: max - min, stdev: Math.round(Math.sqrt(variance) * 100) / 100,
    overloaded: per.filter((p) => p.duties > p.maxLoad).length, idle: per.filter((p) => p.duties === 0).length,
    fair: max - min <= 1 } };
}

module.exports = { detectConflicts, workload };
