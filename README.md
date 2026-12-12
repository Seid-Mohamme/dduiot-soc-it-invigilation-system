# DDU-IT University Examination Invigilation Management System

Role-based, **multi-department** invigilation management for Midterm, Final, Supplementary and other examinations -
Dire Dawa University, Institute of Technology. React (Vite) + Express (serverless) + **PostgreSQL** (SQL), deployable on **Vercel or Netlify**.

## Roles

| Role | Does | Does **not** |
|---|---|---|
| **System Administrator** | Users & roles, departments, staff records, courses, rooms, academic calendar, exam types & assignment rules, notification & security settings, access control, import/export, backup & recovery, audit logs, system reports | Approve or modify academic assignments |
| **Exam Coordinator** | Creates exams, imports schedules, assigns invigilators (automatic / manual), detects conflicts, balances workload, replaces absent staff, submits plans for approval, **publishes** approved plans, monitors exam day, reports | Approve its own plans |
| **Department Head** | Dashboard, reviews workload and conflicts, **approves / rejects / requests modification**, reviews absences, incident reports and completion, historical records | Modify assignments - unless the administrator authorises it for the department |
| **Invigilator** | Sees own duties (after publication), confirms, reports unavailability / delay / absence / incidents, records attendance, submits duty reports, views history, workload and replacements | See other staff's data |

The **System Administrator can edit the permission matrix** (Access Control page). Every record belongs to one **department**; staff only ever see their own department.

## Approval workflow

```
System Administrator   configures departments, users, staff, courses, rooms, academic periods
Exam Coordinator       creates exam sessions and assigns invigilators            (plan = Draft)
                       submits the plan                                          (Pending - locked)
Department Head        reviews workload/conflicts, then Approves  or  Rejects / Requests modification (with comments)
Exam Coordinator       publishes the approved plan; invigilators are notified    (Published)
Invigilators           confirm duties, attend, report - replacements/changes stay possible and are audited
```
A plan = one department + one exam type + one academic period (e.g. *IT - Mid - 2018 E.C Semester I*). Status is tracked as **Draft, Pending, Approved, Rejected, Published**.
While a plan is Pending or Approved it is **locked** for editing; invigilators see nothing until it is Published. Changes to a published schedule notify the affected invigilators.

## First-time setup

1. Create the System Administrator (setup screen). 2. **Departments** - add the schools / departments.
3. **Users & Roles** - create a Department Head and an Exam Coordinator per department (they must change the temporary password at first login).
4. **Staff Records** - register academic staff per department (type or upload Excel/CSV). **A login account is created automatically for every staff member** (email = the staff email, or one generated from the Staff ID such as `ddu.stf.2101@ddu.edu.et`; temporary password `invig@123`, changed at first login). *Create missing logins* covers anyone added earlier.
5. **Courses**, **Rooms**, **Academic Calendar** (mark the current period active), **Configuration** (exam types, rules, security).
6. The Exam Coordinator adds / imports exams, runs auto-assign, and submits the plan.


## Requirements coverage

| ID | Where |
|---|---|
| CO-01/02 manage exams & schedule | Exam Schedule (Mid, Final, Supplementary, Other), Excel import |
| CO-03/04 staff & course information | Staff, Courses |
| CO-05/06/07 assign (multi / auto / manual) | Assignments |
| CO-08 conflict detection | Engine blocks overlaps and rest-rule violations; Workload & Conflicts page |
| CO-09 workload distribution | Auto-assign balances load; Workload & Conflicts (fairness figures) |
| CO-10 replacement | Attendance Requests - free-replacement finder, cancel session, reject |
| CO-11/12 publish & notify | Plans & Approval -> Publish; bell, email, Telegram |
| CO-13 monitor | Exam Day, Incident Reports, duty reports, absences |
| CO-14 reports | Reports & Share - Excel (assignments, staff-wise, course-wise, date-wise, room-wise, summary) + PDF |
| CO-15 submit for approval | Plans & Approval |
| CO-16 assignment history | Assignment History (and Audit Logs) |
| DH-01..03 dashboard, schedule, assignments | Dashboard, Exam Schedule, Assignments (read-only) |
| DH-04/05 workload & conflicts | Workload & Conflicts, plan review panel |
| DH-06/07/08 approve / reject / request modification | Approvals (comments required to reject) |
| DH-09..11 monitor, attendance, incidents | Exam Day, Absences & Feedback, Incident Reports |
| DH-12..14 reports, completion, history | Reports, dashboard completion figures, Assignment History |
| AD-01..03 accounts, roles, access control | Users & Roles, Access Control |
| AD-04..08 departments, staff, courses, rooms, calendar | Departments, Staff Records, Courses, Rooms, Academic Calendar |
| AD-09/10 configuration, notifications | Configuration (exam types, rules, channels, events, Telegram) |
| AD-11/12 import-export, backup | Import / Export & Backup (JSON backup / restore) |
| AD-13..15 audit, security, system reports | Audit Logs, Security tab (password policy, lock-out, session), System Reports |
| IN-01..04, 07, 08, 14 | Login, My Exams, notifications, Duty History & Workload |
| IN-05 confirm | My Exams -> Confirm duty |
| IN-06 unavailability | "I cannot attend" (with evidence) + Availability |
| IN-09 attendance | "I am in the exam room" |
| IN-10 absence / delay | "I will be late", absence workflow |
| IN-11 incidents | Report incident (my exams) |
| IN-12 duty report | My Exams -> Duty report |
| IN-13 replacement information | Duty History & Workload, notifications |
| System: multi-examination, multi-department, Excel/PDF, conflicts, workload, notifications, approval tracking, audit trail, responsive UI, security | all of the above; role-based access + JWT, lock-out, password policy |


## Run locally

```bash
docker compose up -d                 # PostgreSQL (user ddu / password ddu / database invigilation)
cp .env.example server/.env          # then edit JWT_SECRET
npm run install-all
npm run dev                          # API http://localhost:5050 + web http://localhost:5173
npm test                             # end-to-end tests (needs a database: set TEST_DATABASE_URL or DATABASE_URL)
```
Optional: `npm run seed` creates a demo department with admin@ddu.edu.et / admin@1234, head@ddu.edu.et / head@1234, coordinator@ddu.edu.et / coord@1234
(**wipes the database** - local use only). `npm run seed:admin` only creates a System Administrator if none exists.

## Names
An invigilator's name lives in **Staff Records** (one place). Their login, dashboard greeting and every report show that same name.
Department Heads, Coordinators and the Administrator are renamed in **Users & Roles**.

## Database
PostgreSQL, 19 tables with foreign keys and unique indexes (`server/src/models/*.js` define them; `server/src/db/orm.js` creates them).
Backup / restore (Import / Export & Backup page) is a JSON file; for large databases use the provider's own backup.

## Deploy to Vercel (about 10 minutes)

### 1. Create the database (PostgreSQL, free)
1. Create a free project at <https://neon.tech> (or <https://supabase.com>).
2. Copy the **connection string**, for example
   `postgresql://user:password@ep-xxxx.eu-central-1.aws.neon.tech/neondb?sslmode=require`.
3. Nothing else to do: **the tables are created automatically** on the first request (`AUTO_SETUP`), including every index and foreign key.

### 2. Push the project to GitHub
```bash
git init && git add . && git commit -m "Invigilation system"
# create an empty repo on github.com, then:
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```

### 3. Import into Vercel
1. <https://vercel.com/new> -> import the repository. **Leave all build settings as they are** -
   `vercel.json` already sets the install/build commands and output folder.
2. Before pressing *Deploy*, open **Environment Variables** and add:

| Name | Value |
|---|---|
| `DATABASE_URL` | your PostgreSQL connection string from step 1 |
| `JWT_SECRET` | a long random string - generate: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `SETUP_KEY` | any secret word - protects the "create first admin" screen (recommended) |

3. Click **Deploy**.

### 4. Create the System Administrator (no terminal needed)
Open your new `https://<project>.vercel.app` - on a fresh database the login page shows
**"Create the System Administrator"**. Enter name, email, password (8+ chars), optionally the first department, and your `SETUP_KEY`.
That screen disappears for good once the administrator exists. Then follow **"First-time setup"** below.

### 5. (Optional) Turn on "Forgot password?" emails
Without this, the Department Head resets passwords (*User Accounts -> Reset password*). To let people reset
their own password by email, add these Vercel environment variables and redeploy. Any SMTP provider works:

| Name | Example |
|---|---|
| `SMTP_HOST` | `smtp.gmail.com` (Gmail) / `smtp.resend.com` / `smtp-relay.brevo.com` |
| `SMTP_PORT` | `587` (or `465`) |
| `SMTP_USER` | your sending address (Resend: `resend`) |
| `SMTP_PASS` | Gmail **App password** (Google Account -> Security -> 2-Step Verification -> App passwords) or the provider's API key |
| `MAIL_FROM` | `"DDU-IT Invigilation System" <you@gmail.com>` |
| `APP_URL` | optional - your site address, e.g. `https://ddu-invigilation.vercel.app` |

Once set, the login page shows **Forgot your password?**. The emailed link is single-use and valid for 1 hour,
and the page never reveals whether an email has an account. The link goes to the invigilator's real email
(Invigilators -> Email) when one is filled in, otherwise to the login email.

> Health check: `https://<project>.vercel.app/api/health` shows whether the database is connected and
> lists any missing environment variable.

### Updating
Push to GitHub - Vercel redeploys automatically. If you change an environment variable, **redeploy** once.

---

## Deploy to Netlify instead (same code, same database)

The project also contains `netlify.toml` and `netlify/functions/` (the Express API runs as a Netlify Function).

1. Do **step 1 (PostgreSQL)** and **step 2 (GitHub)** above - exactly the same.
2. <https://app.netlify.com> -> **Add new site -> Import an existing project -> GitHub** -> choose the repository.
   Leave the build settings; `netlify.toml` fills them in (build `npm install --prefix client && npm run build --prefix client`, publish `client/dist`).
3. **Site configuration -> Environment variables** -> add `DATABASE_URL`, `JWT_SECRET`, `SETUP_KEY`
   (optional: `SMTP_*`, `CRON_SECRET`, `APP_TZ`) - then **Deploy**.
4. Open `https://<site>.netlify.app` -> "Create the first admin" screen.
5. Check `https://<site>.netlify.app/api/health`.

Netlify notes: functions time out after 10 s on the free plan (enough for normal use); the daily job (`netlify/functions/daily.js`) needs `CRON_SECRET`.
Use **either** Vercel **or** Netlify for one deployment (both can run side by side against the same PostgreSQL database for testing).

## Extra features

- Attendance requests with evidence upload, one-day-before alerts, daily brief by batch, reminders (date, time, room), dark mode, email password reset.
- Daily job (07:00 Ethiopia time) per department: day-before alerts, brief, invigilator reminders - set `CRON_SECRET`.

## Project structure
```
api/index.js              Vercel function entry          netlify/functions/   Netlify entry + scheduled job
client/                   React + Vite SPA (pages/, components/, services/api.js)
server/src/               Express app: models, controllers, services (plans, conflicts, reminders, audit), config/permissions.js
database/seed/seed.js     optional seeder      database/setup.js  creates the tables manually (normally automatic)
```

## Notes & limits
- Each department uses its own staff (no cross-department invigilation). Vercel request bodies are limited to ~4.5 MB; browser backup/restore works up to ~4 MB of data (use your provider's backups for larger databases). Backups contain password hashes - keep them private.
- Evidence files are stored in PostgreSQL (max 2.5 MB each). Netlify functions time out after 10 s on the free plan.
