import CrudPage from '../components/CrudPage.jsx';
import { BATCHES } from '../utils/helpers.js';

const KEYS = {
  code: ['coursecode', 'code', 'course', 'courseno'], title: ['coursetitle', 'title', 'coursename'], creditHours: ['credithours', 'credit', 'crhr', 'ch'],
  enrollment: ['enrollment', 'students', 'studentscount', 'enrolled'], batch: ['batch', 'yearsemester'], instructor: ['instructor', 'lecturer', 'teacher'],
};

/* Courses: managed by the System Administrator, visible to the department's Head and Coordinator */
export default function Courses({ can, notify, adminDept, user }) {
  return (
    <CrudPage title="Courses" sub="Course codes, titles, credit hours, instructors and student enrollment" url="/api/courses" noun="course"
      byDepartment adminDept={adminDept} needsDept={user.role === 'admin'} canManage={can('course.manage')} notify={notify} importKeys={KEYS} templateName="courses"
      defaults={{ creditHours: 3, active: true }}
      columns={[
        { key: 'code', label: 'Code', render: (c) => <b>{c.code}</b> }, { key: 'title', label: 'Title' }, { key: 'creditHours', label: 'Credit hrs' },
        { key: 'instructorName', label: 'Instructor' }, { key: 'enrollment', label: 'Students' }, { key: 'batch', label: 'Batch' },
        ...(user.role === 'admin' ? [{ key: 'dept', label: 'Department', render: (c) => c.dept ? c.dept.code : '' }] : []),
      ]}
      fields={[
        { key: 'code', label: 'Course code', required: true, placeholder: 'CSE2013' }, { key: 'title', label: 'Course title', required: true },
        { key: 'creditHours', label: 'Credit hours', type: 'number' }, { key: 'enrollment', label: 'Student enrollment', type: 'number' },
        { key: 'instructorName', label: 'Instructor' }, { key: 'batch', label: 'Batch', type: 'select', options: BATCHES },
        { key: 'active', type: 'checkbox', label: 'Active' },
      ]} />
  );
}
