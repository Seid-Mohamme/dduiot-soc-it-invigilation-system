const router = require('express').Router();
const a = require('../controllers/adminController');
const cfg = require('../controllers/configController');
const d = require('../controllers/dataController');
const { requireAuth, requireCap } = require('../middleware/auth');

const R = (m, p, caps, fn) => router[m](p, requireAuth, ...(caps ? [requireCap(...caps)] : []), fn);

/* departments */
R('get', '/departments', null, a.listDepartments);
R('post', '/departments', ['dept.manage'], a.createDepartment);
R('put', '/departments/:id', ['dept.manage'], a.updateDepartment);
R('delete', '/departments/:id', ['dept.manage'], a.deleteDepartment);
/* courses */
R('get', '/courses', ['staff.view'], a.listCourses);
R('post', '/courses/import', ['course.manage', 'data.io'], a.importCourses);
R('post', '/courses', ['course.manage'], a.createCourse);
R('put', '/courses/:id', ['course.manage'], a.updateCourse);
R('delete', '/courses/:id', ['course.manage'], a.deleteCourse);
/* rooms */
R('get', '/rooms', ['staff.view', 'exam.view'], a.listRooms);
R('post', '/rooms/import', ['room.manage', 'data.io'], a.importRooms);
R('post', '/rooms', ['room.manage'], a.createRoom);
R('put', '/rooms/:id', ['room.manage'], a.updateRoom);
R('delete', '/rooms/:id', ['room.manage'], a.deleteRoom);
/* academic calendar */
R('get', '/calendar', null, a.listPeriods);
R('post', '/calendar', ['calendar.manage'], a.createPeriod);
R('put', '/calendar/:id', ['calendar.manage'], a.updatePeriod);
R('delete', '/calendar/:id', ['calendar.manage'], a.deletePeriod);
/* configuration + access control */
R('get', '/config/public', null, cfg.getPublic);
R('get', '/config/permissions', ['access.manage'], cfg.getPermissions);
R('put', '/config/permissions', ['access.manage'], cfg.putPermissions);
R('get', '/config', ['config.manage', 'security.manage', 'notif.config'], cfg.get);
R('put', '/config', ['config.manage', 'security.manage', 'notif.config'], cfg.put);
/* data tools */
R('get', '/data/export/:what', ['data.io', 'report.view'], d.exportData);
R('get', '/backup', ['backup.manage'], d.backup);
R('post', '/backup/restore', ['backup.manage'], d.restore);
R('get', '/audit', ['audit.view'], d.audit);
R('get', '/history', ['history.view'], d.history);
R('get', '/workload', ['assign.view'], d.workload);
R('get', '/system/report', ['system.reports'], d.systemReport);

module.exports = router;
