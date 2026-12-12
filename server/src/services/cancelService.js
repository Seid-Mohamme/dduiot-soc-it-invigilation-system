/* Cancel / reinstate an exam session and tell everybody concerned */
const Exam = require('../models/Exam');
const Assignment = require('../models/Assignment');
const AttendanceRequest = require('../models/AttendanceRequest');
const { toInvigilator, toDepartment, examLine } = require('../utils/notify');

const fail = (status, message) => { const e = new Error(message); e.status = status; return e; };

async function cancelExam(examId, reason, actorName) {
  const exam = await Exam.findById(examId);
  if (!exam) throw fail(404, 'Exam not found');
  if (exam.status === 'Cancelled') throw fail(400, 'This exam session is already cancelled');
  exam.status = 'Cancelled';
  exam.cancelReason = String(reason || '').trim();
  exam.cancelledAt = new Date();
  await exam.save();

  /* every invigilator of that session is told - they are free at that time again */
  const assigns = await Assignment.find({ exam: exam._id }).lean();
  for (const a of assigns) {
    await toInvigilator(a.invigilator, {
      type: 'cancel', urgent: true, examId: exam._id, link: 'myexams', dept: exam.dept,
      title: `EXAM CANCELLED: ${exam.courseCode}`,
      body: `${examLine(exam)} has been cancelled by the department${exam.cancelReason ? ': ' + exam.cancelReason : ''}. You do not need to invigilate it.`,
    });
  }
  /* open requests for this exam are closed with this outcome */
  await AttendanceRequest.updateMany({ exam: exam._id, status: 'Pending' },
    { status: 'ExamCancelled', decisionNote: exam.cancelReason, decidedAt: new Date() });

  await toDepartment({
    dept: exam.dept, type: 'cancel', urgent: false, examId: exam._id, link: 'exams', telegram: true,
    title: `Exam session cancelled: ${exam.courseCode}`,
    body: `${examLine(exam)} was cancelled by ${actorName || 'the department'}${exam.cancelReason ? ' - ' + exam.cancelReason : ''}.`,
  });
  return exam;
}

async function reinstateExam(examId) {
  const exam = await Exam.findById(examId);
  if (!exam) throw fail(404, 'Exam not found');
  if (exam.status !== 'Cancelled') throw fail(400, 'This exam session is not cancelled');
  exam.status = 'Scheduled'; exam.cancelReason = ''; exam.cancelledAt = null;
  await exam.save();
  const assigns = await Assignment.find({ exam: exam._id }).lean();
  for (const a of assigns) {
    await toInvigilator(a.invigilator, {
      type: 'info', urgent: true, examId: exam._id, link: 'myexams', dept: exam.dept,
      title: `Exam back on: ${exam.courseCode}`,
      body: `${examLine(exam)} was reinstated - you are assigned again.`,
    });
  }
  return exam;
}

module.exports = { cancelExam, reinstateExam };
