import { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import api, { getToken, setToken, onUnauthorized, setAdminDept, withDept } from './services/api.js';
import Toast from './components/Toast.jsx';
import Icon from './components/Icon.jsx';
import ThemeToggle from './components/ThemeToggle.jsx';
import ChangePasswordModal from './components/ChangePasswordModal.jsx';
import NotificationBell from './components/NotificationBell.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import { initials } from './utils/helpers.js';

/* heavy / rarely used pages are loaded on demand (faster first load) */
const L = (f) => lazy(f);
const Exams = L(() => import('./pages/Exams.jsx'));
const Invigilators = L(() => import('./pages/Invigilators.jsx'));
const Assignments = L(() => import('./pages/Assignments.jsx'));
const Reports = L(() => import('./pages/Reports.jsx'));
const MyExams = L(() => import('./pages/MyExams.jsx'));
const Users = L(() => import('./pages/Users.jsx'));
const Incidents = L(() => import('./pages/Incidents.jsx'));
const DailyBrief = L(() => import('./pages/DailyBrief.jsx'));
const Requests = L(() => import('./pages/Requests.jsx'));
const ExamDay = L(() => import('./pages/ExamDay.jsx'));
const EventReports = L(() => import('./pages/EventReports.jsx'));
const MyAbsences = L(() => import('./pages/MyAbsences.jsx'));
const MyFeedback = L(() => import('./pages/MyFeedback.jsx'));
const Availability = L(() => import('./pages/Availability.jsx'));
const MyHistory = L(() => import('./pages/MyHistory.jsx'));
const Approvals = L(() => import('./pages/Approvals.jsx'));
const Workload = L(() => import('./pages/Workload.jsx'));
const History = L(() => import('./pages/History.jsx'));
const Departments = L(() => import('./pages/Departments.jsx'));
const Courses = L(() => import('./pages/Courses.jsx'));
const Rooms = L(() => import('./pages/Rooms.jsx'));
const Calendar = L(() => import('./pages/Calendar.jsx'));
const Settings = L(() => import('./pages/Settings.jsx'));
const AccessControl = L(() => import('./pages/AccessControl.jsx'));
const DataTools = L(() => import('./pages/DataTools.jsx'));
const AuditLogs = L(() => import('./pages/AuditLogs.jsx'));
const SystemReports = L(() => import('./pages/SystemReports.jsx'));
const AdminDashboard = L(() => import('./pages/AdminDashboard.jsx'));

/* navigation per role.  `need` = the user must hold at least one of these capabilities */
const T = (id, label, icon, group, need, badge) => ({ id, label, icon, group, need, badge });
const NAV = {
  admin: [
    T('dashboard', 'Dashboard', 'dashboard', 'Overview'),
    T('users', 'Users & Roles', 'key', 'Administration', ['users.manage']),
    T('departments', 'Departments', 'building', 'Administration', ['dept.manage']),
    T('staff', 'Staff Records', 'users', 'Academic data', ['staff.manage', 'staff.view']),
    T('courses', 'Courses', 'clipboard', 'Academic data', ['course.manage', 'staff.view']),
    T('rooms', 'Rooms', 'building', 'Academic data', ['room.manage', 'staff.view']),
    T('calendar', 'Academic Calendar', 'calendar', 'Academic data', ['calendar.manage']),
    T('settings', 'Configuration', 'sparkle', 'System', ['config.manage', 'security.manage', 'notif.config']),
    T('access', 'Access Control', 'lock', 'System', ['access.manage']),
    T('data', 'Import / Export & Backup', 'report', 'System', ['data.io', 'backup.manage']),
    T('audit', 'Audit Logs', 'clock', 'System', ['audit.view']),
    T('sysreports', 'System Reports', 'report', 'System', ['system.reports']),
  ],
  head: [
    T('dashboard', 'Dashboard', 'dashboard', 'Overview'),
    T('approvals', 'Approvals', 'check', 'Review & approval', ['plan.review', 'plan.view'], 'pendingApprovals'),
    T('exams', 'Exam Schedule', 'calendar', 'Review & approval', ['exam.view']),
    T('assignments', 'Assignments', 'clipboard', 'Review & approval', ['assign.view']),
    T('workload', 'Workload & Conflicts', 'users', 'Review & approval', ['assign.view']),
    T('staff', 'Staff', 'users', 'Academic data', ['staff.view']),
    T('courses', 'Courses', 'clipboard', 'Academic data', ['staff.view']),
    T('brief', 'Daily Brief', 'building', 'Monitoring', ['monitor.view', 'exam.view']),
    T('examday', 'Exam Day', 'clock', 'Monitoring', ['monitor.view']),
    T('requests', 'Attendance Requests', 'bell', 'Monitoring', ['request.manage', 'monitor.view'], 'pendingRequests'),
    T('events', 'Incident Reports', 'alert', 'Monitoring', ['incident.review', 'monitor.view'], 'openEvents'),
    T('incidents', 'Absences & Feedback', 'alert', 'Monitoring', ['absence.review', 'monitor.view'], 'openAbsences'),
    T('reports', 'Reports & Share', 'report', 'Reports', ['report.view']),
    T('history', 'Assignment History', 'clock', 'Reports', ['history.view']),
  ],
  coordinator: [
    T('dashboard', 'Dashboard', 'dashboard', 'Overview'),
    T('exams', 'Exam Schedule', 'calendar', 'Planning', ['exam.view']),
    T('staff', 'Staff', 'users', 'Planning', ['staff.view']),
    T('courses', 'Courses', 'clipboard', 'Planning', ['staff.view']),
    T('assignments', 'Assignments', 'clipboard', 'Planning', ['assign.view']),
    T('approvals', 'Plans & Approval', 'check', 'Planning', ['plan.view']),
    T('workload', 'Workload & Conflicts', 'users', 'Planning', ['assign.view']),
    T('brief', 'Daily Brief', 'building', 'Exam operations', ['monitor.view', 'exam.view']),
    T('examday', 'Exam Day', 'clock', 'Exam operations', ['monitor.view']),
    T('requests', 'Attendance Requests', 'bell', 'Exam operations', ['request.manage', 'monitor.view'], 'pendingRequests'),
    T('events', 'Incident Reports', 'alert', 'Exam operations', ['monitor.view']),
    T('incidents', 'Absences & Feedback', 'alert', 'Exam operations', ['monitor.view', 'feedback.reply'], 'openAbsences'),
    T('reports', 'Reports & Share', 'report', 'Reports', ['report.view']),
    T('history', 'Assignment History', 'clock', 'Reports', ['history.view']),
  ],
  invigilator: [
    T('myexams', 'My Exams', 'calendar', 'My work'),
    T('myhistory', 'Duty History & Workload', 'clock', 'My work'),
    T('absences', 'Absences & Requests', 'alert', 'My work'),
    T('myevents', 'Incident Reports', 'report', 'My work'),
    T('feedback', 'My Feedback', 'report', 'My work'),
    T('availability', 'Availability & Reminders', 'bell', 'My work'),
  ],
};

const ROLE_LABEL = { admin: 'System Administrator', head: 'Department Head', coordinator: 'Exam Coordinator', invigilator: 'Invigilator' };
const ADMIN_DEPT_PAGES = ['staff', 'courses', 'rooms', 'data'];      // pages where the administrator picks a department
const hashTab = () => decodeURIComponent((window.location.hash || '').replace(/^#\/?/, ''));

export default function App() {
  const [user, setUser] = useState(null);        // null = not logged in
  const [checking, setChecking] = useState(true);
  const [tab, setTabState] = useState('');
  const [exams, setExams] = useState([]);
  const [invs, setInvs] = useState([]);
  const [assigns, setAssigns] = useState([]);
  const [stats, setStats] = useState(null);
  const [config, setConfig] = useState({ examTypes: ['Mid', 'Final'], assignment: {}, activePeriod: '' });
  const [departments, setDepartments] = useState([]);
  const [adminDept, setAdminDeptState] = useState('');
  const [toast, setToast] = useState(null);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [pwModal, setPwModal] = useState(false);
  const toastTimer = useRef(null);
  const menuRef = useRef(null);

  const notify = useCallback((msg, kind = 'ok') => {
    setToast({ msg, kind });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), kind === 'err' ? 6500 : 4500);
  }, []);

  const role = user ? user.role : '';
  const can = useCallback((c) => !!(user && user.caps && user.caps.includes(c)), [user]);
  const isOps = role === 'head' || role === 'coordinator';       // works on ONE department's exams
  const tabs = !user ? [] : (NAV[role] || []).filter((t) => !t.need || t.need.some(can));
  const homeTab = tabs.length ? tabs[0].id : '';

  const setTab = (id) => { window.location.hash = id; setNavOpen(false); };
  useEffect(() => {
    const sync = () => setTabState(hashTab());
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const activeTab = tabs.some((t) => t.id === tab) ? tab : homeTab;
  const activeLabel = (tabs.find((t) => t.id === activeTab) || {}).label || '';

  /* load the data of the working department */
  const reload = async () => {
    if (!user) return;
    if (isOps) {
      const [e, i, a, s] = await Promise.all([
        api('/api/exams'), api('/api/invigilators'), api('/api/assignments'), api('/api/stats/summary'),
      ]);
      setExams(e); setInvs(i); setAssigns(a); setStats(s);
    } else if (role === 'admin') {
      const [i, a] = await Promise.all([api(withDept('/api/invigilators')), api(withDept('/api/assignments'))]);
      setInvs(i); setAssigns(a);
    } else {
      setAssigns(await api('/api/assignments/mine'));
    }
  };

  const run = async (fn, okMsg) => {
    setBusy(true);
    try {
      const r = await fn();
      await reload();
      if (okMsg) notify(typeof okMsg === 'function' ? okMsg(r) : okMsg);
      return r;
    } catch (e) { notify(e.message, 'err'); }
    finally { setBusy(false); }
  };

  /* restore the session on page reload */
  useEffect(() => {
    onUnauthorized(() => { setUser(null); notify('Session expired - please login again', 'warn'); });
    if (!getToken()) { setChecking(false); return; }
    api('/api/auth/me').then(setUser).catch(() => {}).finally(() => setChecking(false));
  }, [notify]);

  useEffect(() => {
    if (!user) return;
    reload().catch((e) => notify(e.message, 'err'));
    api('/api/config/public').then(setConfig).catch(() => {});
    api('/api/departments').then(setDepartments).catch(() => {});
  }, [user && user.id, adminDept]); // eslint-disable-line

  /* sidebar badges refresh every 45 s */
  useEffect(() => {
    if (!isOps) return undefined;
    const t = setInterval(() => api('/api/stats/summary').then(setStats).catch(() => {}), 45000);
    return () => clearInterval(t);
  }, [isOps]);

  useEffect(() => {
    const close = (e) => { if (menuOpen && menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menuOpen]);

  const handleLogin = ({ token, user: u }) => {
    setToken(token); setUser(u);
    window.location.hash = (NAV[u.role] || [])[0] ? NAV[u.role][0].id : '';
  };
  const logout = () => {
    setToken(null); setUser(null); setMenuOpen(false);
    setExams([]); setInvs([]); setAssigns([]); setStats(null); setAdminDept(''); setAdminDeptState('');
    window.location.hash = '';
  };
  const pickDept = (id) => { setAdminDept(id); setAdminDeptState(id); };

  if (checking) return <div className="boot"><div className="spinner" />Loading...</div>;
  if (!user) return (<><Login onLogin={handleLogin} /><Toast toast={toast} onClose={() => setToast(null)} /></>);

  const shared = { user, can, notify, run, busy, go: setTab, config };
  const A = activeTab;
  const sameAsRole = String(user.name || '').trim().toLowerCase() === String(ROLE_LABEL[role] || '').trim().toLowerCase();

  return (
    <div className="app">
      <aside className={'sidebar no-print' + (navOpen ? ' open' : '')}>
        <div className="side-brand">
          <img src="/logo.jpg" alt="Dire Dawa University logo" className="logo-img" />
          <div className="brand-text">
            <h1>Dire Dawa University</h1>
            <p className="brand-sub">Institute of Technology</p>
            <p className="brand-app">Invigilation Management</p>
          </div>
        </div>
        <div className="gold-line" />
        <nav className="side-nav">
          {tabs.map((t, i) => (
            <div key={t.id} style={{ display: 'contents' }}>
              {(i === 0 || tabs[i - 1].group !== t.group) && <div className="side-label">{t.group}</div>}
              <button className={'nav-item' + (A === t.id ? ' active' : '')} onClick={() => setTab(t.id)}>
                <Icon name={t.icon} /> {t.label}
                {t.badge && stats && stats[t.badge] > 0 && <span className="nav-badge">{stats[t.badge]}</span>}
              </button>
            </div>
          ))}
        </nav>
        <div className="side-foot">{user.dept ? user.dept.name : 'All departments'}<br />© {new Date().getFullYear()} DDU-IT</div>
      </aside>
      <div className={'scrim no-print' + (navOpen ? ' show' : '')} onClick={() => setNavOpen(false)} />

      <div className="main">
        <header className="header no-print">
          <button className="menu-btn" aria-label="Open menu" onClick={() => setNavOpen(true)}><Icon name="menu" /></button>
          <div className="header-title">{activeLabel}{user.dept && <span className="dept-chip">{user.dept.code}</span>}</div>
          <div className="header-right">
            {role === 'admin' && ADMIN_DEPT_PAGES.includes(A) && (
              <select className="dept-select" value={adminDept} onChange={(e) => pickDept(e.target.value)} aria-label="Department">
                <option value="">All departments</option>
                {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
              </select>
            )}
            <ThemeToggle />
            <NotificationBell user={user} go={setTab} />
            <div className="user-box" ref={menuRef}>
              <button className="user-btn" onClick={() => setMenuOpen(!menuOpen)} aria-haspopup="menu" aria-expanded={menuOpen}>
                <span className="avatar">{initials(user.name)}</span>
                <span className="user-meta">
                  <span className="user-name">{user.name}</span>
                  {/* when the person's name is the same as their role (e.g. "Exam Coordinator"), show the department instead of repeating it */}
                  <span className="user-role">{sameAsRole ? (user.dept ? user.dept.name : 'All departments') : ROLE_LABEL[role]}</span>
                </span>
                <Icon name="chevron" size={15} />
              </button>
              {menuOpen && (
                <div className="dropdown" role="menu">
                  <div className="dd-head"><b>{user.name}</b>{!sameAsRole && <span>{ROLE_LABEL[role]}</span>}<span>{user.email}</span>{user.dept && <span style={{ display: 'block' }}>{user.dept.name}</span>}</div>
                  <button className="dd-item" onClick={() => { setMenuOpen(false); setPwModal(true); }}><Icon name="lock" /> Change password</button>
                  <button className="dd-item danger" onClick={logout}><Icon name="logout" /> Logout</button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="wrap">
          <Suspense fallback={<div className="page-loading"><div className="spinner" /></div>}>
            {/* ---------- System Administrator ---------- */}
            {A === 'dashboard' && role === 'admin' && <AdminDashboard {...shared} />}
            {A === 'users' && role === 'admin' && <Users {...shared} departments={departments} />}
            {A === 'departments' && <Departments {...shared} onChanged={() => api('/api/departments').then(setDepartments)} />}
            {A === 'calendar' && <Calendar {...shared} />}
            {A === 'settings' && <Settings {...shared} />}
            {A === 'access' && <AccessControl {...shared} />}
            {A === 'data' && <DataTools {...shared} departments={departments} adminDept={adminDept} />}
            {A === 'audit' && <AuditLogs {...shared} departments={departments} />}
            {A === 'sysreports' && <SystemReports {...shared} />}
            {/* ---------- shared academic data pages ---------- */}
            {A === 'staff' && <Invigilators key={adminDept} invs={invs} assigns={assigns} {...shared} departments={departments} adminDept={adminDept} />}
            {A === 'courses' && <Courses key={adminDept} {...shared} adminDept={adminDept} />}
            {A === 'rooms' && <Rooms key={adminDept} {...shared} adminDept={adminDept} />}
            {/* ---------- Department Head / Exam Coordinator ---------- */}
            {A === 'dashboard' && isOps && <Dashboard {...shared} stats={stats} exams={exams} invs={invs} assigns={assigns} />}
            {A === 'exams' && isOps && <Exams {...shared} exams={exams} assigns={assigns} />}
            {A === 'assignments' && isOps && <Assignments {...shared} exams={exams} invs={invs} assigns={assigns} />}
            {A === 'approvals' && isOps && <Approvals {...shared} />}
            {A === 'workload' && isOps && <Workload {...shared} />}
            {A === 'brief' && isOps && <DailyBrief notify={notify} go={setTab} can={can} />}
            {A === 'examday' && isOps && <ExamDay {...shared} exams={exams} assigns={assigns} />}
            {A === 'requests' && isOps && <Requests {...shared} />}
            {A === 'events' && isOps && <EventReports {...shared} exams={exams} />}
            {A === 'incidents' && isOps && <Incidents {...shared} />}
            {A === 'reports' && isOps && <Reports {...shared} exams={exams} invs={invs} assigns={assigns} stats={stats} />}
            {A === 'history' && isOps && <History {...shared} />}
            {/* ---------- Invigilator ---------- */}
            {A === 'myexams' && <MyExams {...shared} assigns={assigns} reload={reload} />}
            {A === 'myhistory' && <MyHistory {...shared} assigns={assigns} />}
            {A === 'absences' && <MyAbsences notify={notify} reload={reload} />}
            {A === 'myevents' && <EventReports {...shared} exams={assigns.map((a) => a.exam)} />}
            {A === 'feedback' && <MyFeedback assigns={assigns} notify={notify} />}
            {A === 'availability' && <Availability notify={notify} />}
          </Suspense>
        </main>
      </div>

      {(user.mustChangePassword || pwModal) && (
        <ChangePasswordModal
          forced={user.mustChangePassword}
          onClose={() => setPwModal(false)}
          onDone={() => { setUser({ ...user, mustChangePassword: false }); setPwModal(false); notify('Password changed successfully'); }}
        />
      )}
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
