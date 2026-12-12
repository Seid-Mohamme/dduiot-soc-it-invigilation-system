/* =====================================================================
   Roles and capabilities (the "Access Control" matrix)
   admin       System Administrator  - configuration, users, departments, security, backup. NOT academic approvals.
   head        Department Head       - review / approve / reject, oversight. Does not modify assignments unless authorised.
   coordinator Exam Coordinator      - plans exams, assigns invigilators, publishes, monitors.
   invigilator Instructor / invigilator - own duties only.
   The System Administrator can change the matrix (except the locked entries) in the UI.
   ===================================================================== */
const ROLES = ['admin', 'head', 'coordinator', 'invigilator'];
const ROLE_LABEL = { admin: 'System Administrator', head: 'Department Head', coordinator: 'Exam Coordinator', invigilator: 'Invigilator' };

/* capability -> description (shown in the Access Control page) */
const CAPS = {
  'exam.view': 'View examination schedules',
  'exam.manage': 'Create / edit / cancel exams and import schedules',
  'staff.view': 'View staff, courses and rooms',
  'assign.view': 'View invigilator assignments',
  'assign.manage': 'Assign, replace and modify invigilators (auto / manual)',
  'request.manage': 'Decide "cannot attend" requests (replace / cancel)',
  'plan.view': 'View invigilation plans and approval status',
  'plan.submit': 'Submit a plan for approval / reopen it',
  'plan.review': 'Approve, reject or request modification of plans',
  'plan.publish': 'Publish approved plans to invigilators',
  'monitor.view': 'Monitor examinations (attendance, incidents, completion)',
  'monitor.manage': 'Record absences and exam-day actions',
  'absence.review': 'Review absences and take disciplinary measures',
  'incident.review': 'Review and respond to incident / event reports',
  'notify.send': 'Send notifications, reminders and the daily brief',
  'report.view': 'Generate and export reports',
  'history.view': 'View assignment history',
  'feedback.reply': 'Reply to invigilator feedback',
  'telegram.send': 'Share reports through the Telegram group',
  'users.manage': 'Create, edit, deactivate user accounts',
  'roles.manage': 'Assign roles to users',
  'access.manage': 'Define permissions of each role',
  'dept.manage': 'Manage schools and departments',
  'staff.manage': 'Register and manage staff records',
  'course.manage': 'Manage courses',
  'room.manage': 'Manage examination rooms',
  'calendar.manage': 'Configure academic years, semesters and exam periods',
  'config.manage': 'Configure exam types, assignment rules and system settings',
  'notif.config': 'Configure notification settings and Telegram',
  'data.io': 'Import and export system data',
  'backup.manage': 'Backup and recovery',
  'audit.view': 'View audit logs',
  'security.manage': 'Manage password policy and access security',
  'system.reports': 'View system usage reports',
};

const DEFAULTS = {
  admin: ['exam.view', 'staff.view', 'assign.view', 'plan.view', 'users.manage', 'roles.manage', 'access.manage', 'dept.manage', 'staff.manage',
    'course.manage', 'room.manage', 'calendar.manage', 'config.manage', 'notif.config', 'data.io', 'backup.manage', 'audit.view', 'security.manage', 'system.reports', 'report.view'],
  head: ['exam.view', 'staff.view', 'assign.view', 'plan.view', 'plan.review', 'monitor.view', 'absence.review', 'incident.review', 'notify.send',
    'report.view', 'history.view', 'feedback.reply', 'telegram.send'],
  coordinator: ['exam.view', 'exam.manage', 'staff.view', 'assign.view', 'assign.manage', 'request.manage', 'plan.view', 'plan.submit', 'plan.publish',
    'monitor.view', 'monitor.manage', 'notify.send', 'report.view', 'history.view', 'feedback.reply', 'telegram.send'],
  invigilator: [],
};

/* the Department Head gets these ONLY when the System Administrator authorised it for the department */
const HEAD_AUTHORISED = ['exam.manage', 'assign.manage', 'request.manage', 'monitor.manage'];
/* entries that can never be removed from the System Administrator (prevents locking everyone out) */
const LOCKED = { admin: ['users.manage', 'roles.manage', 'access.manage', 'config.manage'] };

const defaultAllows = (role, cap) => (DEFAULTS[role] || []).includes(cap);

/* effective permission from the stored overrides */
function allows(overrides, role, cap) {
  if ((LOCKED[role] || []).includes(cap)) return true;
  const o = overrides && overrides[role] && overrides[role][cap];
  return typeof o === 'boolean' ? o : defaultAllows(role, cap);
}

module.exports = { ROLES, ROLE_LABEL, CAPS, DEFAULTS, HEAD_AUTHORISED, LOCKED, allows };
