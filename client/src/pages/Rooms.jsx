import CrudPage from '../components/CrudPage.jsx';

const KEYS = { name: ['name', 'room', 'roomname', 'roomno', 'hall'], location: ['location', 'building', 'block', 'floor'], capacity: ['capacity', 'seats', 'seating', 'seatingcapacity'] };

/* Examination rooms (blank department = shared by all departments) */
export default function Rooms({ can, notify, adminDept, user }) {
  return (
    <CrudPage title="Examination Rooms" sub="Rooms, locations and seating capacities (rooms without a department are shared)" url="/api/rooms" noun="room"
      byDepartment adminDept={adminDept} canManage={can('room.manage')} notify={notify} importKeys={KEYS} templateName="rooms" defaults={{ active: true, capacity: 40 }}
      columns={[
        { key: 'name', label: 'Room', render: (r) => <b>{r.name}</b> }, { key: 'location', label: 'Location' }, { key: 'capacity', label: 'Seats' },
        { key: 'dept', label: 'Department', render: (r) => r.dept ? r.dept.code : <span className="badge status">Shared</span> },
        { key: 'active', label: 'Status', render: (r) => r.active === false ? <span className="badge off">Inactive</span> : <span className="badge on">Active</span> },
      ]}
      fields={[
        { key: 'name', label: 'Room name / number', required: true, placeholder: 'Room 201' }, { key: 'location', label: 'Location', placeholder: 'Block A, 2nd floor' },
        { key: 'capacity', label: 'Seating capacity', type: 'number' }, { key: 'active', type: 'checkbox', label: 'Available for exams' },
      ]} />
  );
}
