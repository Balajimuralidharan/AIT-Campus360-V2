# Student Attendance Management System (Web + Windows Desktop)

Phase 1 starter: FastAPI + MySQL + React + Vite + pywebview.

## Requirements
- Windows 10/11
- Python 3.11+
- Node.js 20+
- MySQL Server 8+
- VS Code (recommended)

## 1. Create the database
Open MySQL Workbench or the MySQL command line and run:

```sql
CREATE DATABASE student_attendance
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
```

The backend creates the `students` table automatically when it starts.

## 2. Backend setup
Open a terminal in `backend`:

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `backend/.env` and set your actual MySQL username/password.
Default example:
`mysql+pymysql://root:YOUR_PASSWORD@127.0.0.1:3306/student_attendance`

Start the API:

```powershell
uvicorn app.main:app --reload
```

Check:
- API health: http://127.0.0.1:8000/health
- Interactive API docs: http://127.0.0.1:8000/docs

## 3. Web frontend setup
Open a second terminal in `frontend`:

```powershell
npm install
npm run dev
```

Open the URL printed by Vite, usually http://127.0.0.1:5173.

## 4. Windows desktop mode
Keep the backend and Vite frontend running. Open a third terminal in `desktop`:

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python run_desktop.py
```

The desktop window opens the same React application. This starter uses the development server; later we can package it as an installable `.exe`.

## 5. Test the first module
In the UI:
1. Add a student with a unique roll number and email.
2. Confirm the student appears in the table.
3. Search by name, roll number or email.
4. Edit a student's name, email or department.
5. Delete a test record.

You can also test in Swagger at `/docs`:
- `POST /api/students`
- `GET /api/students`
- `GET /api/students/{student_id}`
- `PUT /api/students/{student_id}`
- `DELETE /api/students/{student_id}`

## Project scope and next phases
- This is the first working milestone: student CRUD and database connectivity.
- Authentication, roles, attendance sessions, attendance marking, reporting and LangGraph agent tools are intentionally separate upcoming milestones.
- Never put database passwords or API keys in frontend code or commit `.env`.
