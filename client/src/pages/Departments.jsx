import CrudPage from '../components/CrudPage.jsx';

/* System Administrator: schools and departments */
export default function Departments({ can, notify, onChanged }) {
  return (
    <CrudPage title="Departments" sub="Schools, departments and academic units - every exam, staff member and account belongs to one department"
      url="/api/departments" noun="department" canManage={can('dept.manage')} notify={notify} onChanged={onChanged}
      defaults={{ active: true, allowHeadModify: false }}
      columns={[
        { key: 'name', label: 'Department', render: (d) => <><b>{d.name}</b><div className="sub">{d.school}</div></> },
        { key: 'code', label: 'Code' },
        { key: 'users', label: 'Users' }, { key: 'staff', label: 'Staff' }, { key: 'exams', label: 'Exams' },
        { key: 'allowHeadModify', label: 'Head may modify', render: (d) => d.allowHeadModify ? <span className="badge accepted">Authorised</span> : <span className="badge status">View / approve only</span> },
        { key: 'active', label: 'Status', render: (d) => d.active === false ? <span className="badge off">Inactive</span> : <span className="badge on">Active</span> },
      ]}
      fields={[
        { key: 'name', label: 'Department name', required: true, full: true, placeholder: 'Information Technology' },
        { key: 'code', label: 'Code', placeholder: 'IT' },
        { key: 'school', label: 'School / faculty', placeholder: 'School of Computing' },
        { key: 'description', label: 'Description', type: 'textarea' },
        { key: 'allowHeadModify', type: 'checkbox', label: 'Authorise the Department Head to modify assignments' },
        { key: 'active', type: 'checkbox', label: 'Active' },
      ]} />
  );
}
