/* loads every model so relations and tables are registered before the schema is created */
module.exports = {
  Department: require('./Department'), User: require('./User'), Invigilator: require('./Invigilator'), AcademicPeriod: require('./AcademicPeriod'),
  AssignmentPlan: require('./AssignmentPlan'), Exam: require('./Exam'), Assignment: require('./Assignment'), Attachment: require('./Attachment'),
  AttendanceRequest: require('./AttendanceRequest'), AuditLog: require('./AuditLog'), Course: require('./Course'), DutyReport: require('./DutyReport'),
  EventReport: require('./EventReport'), Feedback: require('./Feedback'), MissedInvigilation: require('./MissedInvigilation'),
  Notification: require('./Notification'), Room: require('./Room'), Setting: require('./Setting'), SystemConfig: require('./SystemConfig'),
};
