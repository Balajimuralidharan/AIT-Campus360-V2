# AIT Campus360 – Smart Institute Management System

<p align="center">

  **AIT CAMPUS360 | VERSION 2.0**

  *Smart Attendance • Student Management • AI-Powered Institute Administration*

</p>

---

## About the Project

**AIT Campus360** is a desktop-based institute management application designed to simplify and digitize everyday academic and administrative activities.

Version 2.0 brings together student management, attendance tracking, enquiry management, billing, Excel data management, reports, and an AI assistant in one integrated application.

The system uses a Python FastAPI backend, React frontend, and MySQL database, with a Windows desktop interface.

## Key Features

| Module | Description |
|---|---|
| Admin Secure Login | Secure administrator authentication |
| Student Management | Manage student records and information |
| Student Enquiries | Maintain and track student enquiries |
| Attendance Management | Record and manage daily attendance |
| Low Attendance Alerts | Identify students with low attendance |
| Reports & Analytics | View attendance and institute reports |
| AI Assistant | AI-powered assistance for institute operations |
| Excel Data Management | Import and manage Excel records |
| Billing & Payments | Generate invoices and manage fee payments |
| Windows Desktop App | Run the application as a Windows desktop application |

## Technology Stack

**Backend**
- Python
- FastAPI
- SQLAlchemy
- MySQL
- LangGraph / AI integration

**Frontend**
- React.js
- Vite
- JavaScript
- CSS

**Desktop Application**
- PyWebView
- PyInstaller
- Inno Setup

**Database**
- MySQL 8.0+

## Project Architecture

```text
AIT-Campus360-V2/
│
├── backend/
│   ├── app/
│   │   ├── ai/
│   │   ├── routers/
│   │   ├── services/
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── models.py
│   │   └── main.py
│   │
│   ├── requirements.txt
│   └── .env.example
│
├── frontend/
│   ├── src/
│   │   ├── AIChat.jsx
│   │   ├── App.jsx
│   │   ├── Billing.jsx
│   │   ├── ExcelDataManagement.jsx
│   │   └── login.jsx
│   │
│   ├── package.json
│   └── vite.config.js
│
├── desktop/
│   ├── run_desktop.py
│   ├── requirements.txt
│   └── AttendAI.iss
│
├── .gitignore
└── README.md
```

## Installation

### Windows Desktop Application

The Windows installer will be published under the GitHub Releases section.

1. Download `AIT_Campus360_Setup.exe` from Releases.
2. Install MySQL Server 8.0 or later.
3. Configure the application database.
4. Launch AIT Campus360.
5. Sign in using the administrator credentials configured for your installation.

### Developer Setup

**Prerequisites**

- Windows 10/11
- Python 3.11+
- Node.js 20+
- MySQL Server 8.0+
- Git

**1. Clone the repository**

```bash
git clone https://github.com/Balajimuralidharan/AIT-Campus360-V2.git
cd AIT-Campus360-V2
```

**2. Configure the backend**

```powershell
cd backend
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `backend/.env` and configure your MySQL connection:

```env
DATABASE_URL=mysql+pymysql://YOUR_DB_USER:YOUR_PASSWORD@127.0.0.1:3306/YOUR_DATABASE
```

**3. Start the backend**

```powershell
uvicorn app.main:app --host 127.0.0.1 --port 8001
```

API documentation:

- http://127.0.0.1:8001/docs

**4. Start the frontend**

Open another terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open the local Vite URL displayed in your terminal.

## Security

- Database credentials must be configured locally.
- Never commit `.env` files or private API keys.
- Administrator passwords are hashed before storage.
- Database backups containing real student information should not be published publicly.

## Version Information

| Detail | Information |
|---|---|
| Project | AIT Campus360 |
| Version | 2.0.0 |
| Application Type | Windows Desktop + Web Frontend |
| Backend | FastAPI |
| Frontend | React + Vite |
| Database | MySQL |
| Repository | Public GitHub Repository |

## Developer

**Balaji Muralidharan**

Python Full Stack Developer | AI/ML Enthusiast

GitHub: https://github.com/Balajimuralidharan

Portfolio: https://balajiportfolio-omega.vercel.app/

Portfolio 2: https://balajiwebfolio.vercel.app/

---

<p align="center">

  **AIT Campus360 – Making Institute Management Smarter.**

</p>
---

## Application Screenshots

<table>
<tr>
<td align="center"><strong>Dashboard</strong><br><img src="screenshots/dashboard.png" width="280" alt="Dashboard"></td>
<td align="center"><strong>Student Management</strong><br><img src="screenshots/students.png" width="280" alt="Student Management"></td>
<td align="center"><strong>Student Enquiries</strong><br><img src="screenshots/student-enquiries.png" width="280" alt="Student Enquiries"></td>
</tr>
<tr>
<td align="center"><strong>Attendance Management</strong><br><img src="screenshots/attendance.png" width="280" alt="Attendance Management"></td>
<td align="center"><strong>Low Attendance Alerts</strong><br><img src="screenshots/low-attendance-alerts.png" width="280" alt="Low Attendance Alerts"></td>
<td align="center"><strong>Reports & Analytics</strong><br><img src="screenshots/reports-analytics.png" width="280" alt="Reports and Analytics"></td>
</tr>
<tr>
<td align="center"><strong>Billing & Payments</strong><br><img src="screenshots/billing.png" width="280" alt="Billing and Payments"></td>
<td align="center"><strong>AI Assistant</strong><br><img src="screenshots/ai-assistant.png" width="280" alt="AI Assistant"></td>
<td align="center"><strong>Excel Data Management</strong><br><img src="screenshots/excel-management.png" width="280" alt="Excel Data Management"></td>
</tr>
</table>
