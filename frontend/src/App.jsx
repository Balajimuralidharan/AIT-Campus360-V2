
import { useEffect, useMemo, useState } from "react";
import {
  Activity, BookOpen, Bot, LayoutDashboard, Plus,
  Search, Pencil, Trash2, Users, X, RefreshCw,
  AlertCircle, LogIn, LogOut, CheckCircle2,
  CalendarCheck, ClipboardCheck, FileText, TrendingUp, Download,
  UserPlus, ClipboardList, FileSpreadsheet, ReceiptText
} from "lucide-react";

import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid
} from "recharts";

import AIChat from "./AIChat";
import ExcelDataManagement from "./ExcelDataManagement";
import BillingPage from "./Billing";

const API = "http://127.0.0.1:8001";

function getToday() {
  const now = new Date();
  const offset = now.getTimezoneOffset();

  return new Date(now.getTime() - offset * 60000)
    .toISOString()
    .slice(0, 10);
}

function getDateString(date) {
  const offset = date.getTimezoneOffset();

  return new Date(date.getTime() - offset * 60000)
    .toISOString()
    .slice(0, 10);
}

function formatTime(value) {
  if (!value) return "â€”";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "â€”";

  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true
  });
}

function calculateWorkingHours(checkIn, checkOut) {
  if (!checkIn || !checkOut) return "Pending";

  const minutes = Math.floor(
    (new Date(checkOut) - new Date(checkIn)) / 60000
  );

  if (!Number.isFinite(minutes) || minutes < 0) return "â€”";

  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function toDateTimeLocal(value) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  const pad = n => String(n).padStart(2, "0");

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function App() {
  // AUTHENTICATION

  const [token, setToken] = useState(
    () => localStorage.getItem("admin_token")
  );

  const [authLoading, setAuthLoading] = useState(true);
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [adminUsername, setAdminUsername] = useState("");

  const [activePage, setActivePage] = useState("students");
  const [students, setStudents] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // STUDENT ENQUIRY MANAGEMENT STATE

  const [enquiries, setEnquiries] = useState([]);
  const [enquiryLoading, setEnquiryLoading] = useState(false);
  const [enquirySearch, setEnquirySearch] = useState("");
  const [enquiryStatusFilter, setEnquiryStatusFilter] = useState("All");
  const [enquiryModalOpen, setEnquiryModalOpen] = useState(false);
  const [editingEnquiry, setEditingEnquiry] = useState(null);
  const [enquirySaving, setEnquirySaving] = useState(false);
  const [convertingEnquiry, setConvertingEnquiry] = useState(null);
  const [convertModalOpen, setConvertModalOpen] = useState(false);
  const [convertSaving, setConvertSaving] = useState(false);

  const emptyEnquiryForm = {
    full_name: "",
    qualification: "",
    mobile_number: "",
    email: "",
    course_interested: "",
    enquiry_date: getToday(),
    remarks: "",
    status: "Enquiry",
    not_joined_reason: ""
  };

  const [enquiryForm, setEnquiryForm] = useState(emptyEnquiryForm);
  const [conversionForm, setConversionForm] = useState({
    roll_number: "",
    department: "Computer Science",
    email: ""
  });

  // STUDENT FORM

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);

  const [form, setForm] = useState({
    roll_number: "",
    full_name: "",
    email: "",
    department: "Computer Science",
    course_title: ""
  });

  // ATTENDANCE STATE

  const [attendanceDate, setAttendanceDate] = useState(getToday());
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [attendanceStatus, setAttendanceStatus] = useState({});
  const [attendanceRemarks, setAttendanceRemarks] = useState({});
  const [markingId, setMarkingId] = useState(null);

  // DASHBOARD ANALYTICS STATE

  const [analyticsRecords, setAnalyticsRecords] = useState([]);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  // LOW ATTENDANCE ALERT STATE

  const [lowAttendanceData, setLowAttendanceData] = useState({
    threshold: 75,
    total_students_evaluated: 0,
    low_attendance_count: 0,
    students_without_records: [],
    alerts: []
  });
  const [lowAttendanceThreshold, setLowAttendanceThreshold] = useState(75);
  const [lowAttendanceSearch, setLowAttendanceSearch] = useState("");
  const [lowAttendanceFilter, setLowAttendanceFilter] = useState("All");
  const [lowAttendanceLoading, setLowAttendanceLoading] = useState(false);
  const [lowAttendanceError, setLowAttendanceError] = useState("");

  // ATTENDANCE EDIT STATE

  const [attendanceEditOpen, setAttendanceEditOpen] = useState(false);
  const [attendanceEditing, setAttendanceEditing] = useState(null);

  const [attendanceEditForm, setAttendanceEditForm] = useState({
    status: "Present",
    remarks: "",
    check_in_time: "",
    check_out_time: ""
  });

  const [attendanceSaving, setAttendanceSaving] = useState(false);

  // REPORTS STATE

  const [reportStudentId, setReportStudentId] = useState("");
  const [studentReport, setStudentReport] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [monthlyReportMonth, setMonthlyReportMonth] = useState(getToday().slice(0, 7));
  const [monthlyReportLoading, setMonthlyReportLoading] = useState(false);

  // API HELPER

  async function apiFetch(url, options = {}) {
    const headers = {
      ...(options.headers || {}),
      Authorization: `Bearer ${token}`
    };

    const response = await fetch(url, {
      ...options,
      headers
    });

    if (response.status === 401) {
      localStorage.removeItem("admin_token");
      setToken(null);
      setAdminUsername("");
      setLoginPassword("");
      setLoginError("Your session has expired. Please log in again.");
    }

    return response;
  }

  // VERIFY ADMIN SESSION

  useEffect(() => {
    async function verifySession() {
      if (!token) {
        setAuthLoading(false);
        return;
      }

      try {
        const response = await fetch(`${API}/api/auth/me`, {
          headers: {
            Authorization: `Bearer ${token}`
          }
        });

        if (!response.ok) {
          localStorage.removeItem("admin_token");
          setToken(null);
          return;
        }

        const data = await response.json();
        setAdminUsername(data.username);
      } catch {
        localStorage.removeItem("admin_token");
        setToken(null);
        setLoginError("Unable to connect to the authentication server.");
      } finally {
        setAuthLoading(false);
      }
    }

    verifySession();
  }, [token]);

  // ADMIN LOGIN

  async function handleLogin(event) {
    event.preventDefault();

    setLoginLoading(true);
    setLoginError("");

    try {
      const response = await fetch(`${API}/api/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          username: loginUsername.trim(),
          password: loginPassword
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Invalid username or password.");
      }

      localStorage.setItem("admin_token", data.access_token);

      setAdminUsername(data.username);
      setToken(data.access_token);
      setLoginPassword("");
    } catch (err) {
      setLoginError(err.message || "Login failed.");
    } finally {
      setLoginLoading(false);
    }
  }

  // ADMIN LOGOUT

  function handleLogout() {
    localStorage.removeItem("admin_token");

    setToken(null);
    setAdminUsername("");
    setLoginUsername("");
    setLoginPassword("");
    setActivePage("students");
    setLoginError("");
    setNotice("");
    setError("");
  }

  // LOAD STUDENTS

  async function loadStudents(term = search) {
    setLoading(true);
    setError("");

    try {
      const url = new URL(`${API}/api/students`);

      if (term.trim()) {
        url.searchParams.set("search", term.trim());
      }

      const response = await apiFetch(url);

      if (!response.ok) {
        throw new Error("Could not load students. Check the API.");
      }

      const data = await response.json();

      setStudents(data);

      if (data.length && !reportStudentId) {
        setReportStudentId(String(data[0].id));
      }
    } catch (err) {
      setError(err.message || "Unable to connect to backend.");
    } finally {
      setLoading(false);
    }
  }

  // LOAD SELECTED DATE ATTENDANCE

  async function loadAttendance() {
    setAttendanceLoading(true);
    setError("");

    try {
      const url = new URL(`${API}/api/attendance/`);

      url.searchParams.set("attendance_date", attendanceDate);

      const response = await apiFetch(url);

      if (!response.ok) {
        throw new Error("Could not load attendance records.");
      }

      setAttendanceRecords(await response.json());
    } catch (err) {
      setError(err.message || "Unable to load attendance.");
    } finally {
      setAttendanceLoading(false);
    }
  }

  // LOAD ALL ATTENDANCE FOR DASHBOARD

  async function loadAnalytics() {
    setAnalyticsLoading(true);

    try {
      const response = await apiFetch(`${API}/api/attendance/`);

      if (!response.ok) {
        throw new Error("Unable to load dashboard analytics.");
      }

      const data = await response.json();

      setAnalyticsRecords(data);
    } catch (err) {
      setError(err.message || "Unable to load analytics.");
    } finally {
      setAnalyticsLoading(false);
    }
  }

  // LOAD LOW ATTENDANCE ALERTS FROM FASTAPI

  async function loadLowAttendance(threshold = lowAttendanceThreshold) {
    setLowAttendanceLoading(true);
    setLowAttendanceError("");

    try {
      const response = await apiFetch(
        `${API}/api/attendance/low-attendance?threshold=${encodeURIComponent(threshold)}`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.detail || "Unable to load low attendance alerts.");
      }

      setLowAttendanceData(data);
    } catch (err) {
      setLowAttendanceError(err.message || "Unable to load low attendance alerts.");
    } finally {
      setLowAttendanceLoading(false);
    }
  }

  // LOAD INDIVIDUAL STUDENT REPORT

  async function loadStudentReport(studentId = reportStudentId) {
    if (!studentId) {
      setStudentReport(null);
      return;
    }

    setReportLoading(true);
    setError("");

    try {
      const response = await apiFetch(
        `${API}/api/attendance/student/${studentId}/report`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.detail || "Could not load report.");
      }

      setStudentReport(data);
    } catch (err) {
      setStudentReport(null);
      setError(err.message || "Unable to load attendance report.");
    } finally {
      setReportLoading(false);
    }
  }


  // LOAD STUDENT ENQUIRIES

  async function loadEnquiries() {
    setEnquiryLoading(true);

    try {
      const response = await apiFetch(`${API}/api/enquiries`);

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data?.detail || "Unable to load student enquiries.");
      }

      const data = await response.json();
      setEnquiries(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || "Unable to load student enquiries.");
    } finally {
      setEnquiryLoading(false);
    }
  }

  function openAddEnquiry() {
    setEditingEnquiry(null);
    setEnquiryForm({ ...emptyEnquiryForm, enquiry_date: getToday() });
    setEnquiryModalOpen(true);
    setError("");
    setNotice("");
  }

  function openEditEnquiry(enquiry) {
    setEditingEnquiry(enquiry);
    setEnquiryForm({
      full_name: enquiry.full_name || "",
      qualification: enquiry.qualification || "",
      mobile_number: enquiry.mobile_number || "",
      email: enquiry.email || "",
      course_interested: enquiry.course_interested || "",
      enquiry_date: enquiry.enquiry_date || getToday(),
      remarks: enquiry.remarks || "",
      status: enquiry.status || "Enquiry",
      not_joined_reason: enquiry.not_joined_reason || ""
    });
    setEnquiryModalOpen(true);
    setError("");
    setNotice("");
  }

  async function saveEnquiry(event) {
    event.preventDefault();
    setError("");
    setNotice("");

    if (enquiryForm.status === "Not Joined" && !enquiryForm.not_joined_reason.trim()) {
      setError("Please enter a reason for not joining.");
      return;
    }

    const payload = {
      full_name: enquiryForm.full_name.trim(),
      qualification: enquiryForm.qualification.trim(),
      mobile_number: enquiryForm.mobile_number.trim(),
      email: enquiryForm.email.trim() || null,
      course_interested: enquiryForm.course_interested.trim(),
      enquiry_date: enquiryForm.enquiry_date || null,
      remarks: enquiryForm.remarks.trim() || null
    };

    if (editingEnquiry) {
      payload.status = enquiryForm.status;
      payload.not_joined_reason =
        enquiryForm.status === "Not Joined"
          ? enquiryForm.not_joined_reason.trim()
          : null;
    }

    setEnquirySaving(true);

    try {
      const response = await apiFetch(
        editingEnquiry
          ? `${API}/api/enquiries/${editingEnquiry.id}`
          : `${API}/api/enquiries`,
        {
          method: editingEnquiry ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data?.detail || "Unable to save enquiry.");
      }

      setEnquiryModalOpen(false);
      setEditingEnquiry(null);
      setNotice(editingEnquiry ? "Enquiry updated successfully." : "Enquiry created successfully.");
      await loadEnquiries();
    } catch (err) {
      setError(err.message || "Unable to save enquiry.");
    } finally {
      setEnquirySaving(false);
    }
  }

  async function deleteEnquiry(enquiry) {
    if (!window.confirm(`Delete the enquiry for ${enquiry.full_name}?`)) return;

    setError("");
    setNotice("");

    try {
      const response = await apiFetch(`${API}/api/enquiries/${enquiry.id}`, {
        method: "DELETE"
      });
      const data = response.status === 204 ? null : await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data?.detail || "Unable to delete enquiry.");
      }

      setNotice("Enquiry deleted successfully.");
      await loadEnquiries();
    } catch (err) {
      setError(err.message || "Unable to delete enquiry.");
    }
  }

  function openConvertEnquiry(enquiry) {
    setConvertingEnquiry(enquiry);
    setConversionForm({
      roll_number: "",
      department: "Computer Science",
      email: enquiry.email || ""
    });
    setConvertModalOpen(true);
    setError("");
    setNotice("");
  }

  async function convertEnquiry(event) {
    event.preventDefault();
    if (!convertingEnquiry) return;

    setConvertSaving(true);
    setError("");
    setNotice("");

    const payload = {
      roll_number: conversionForm.roll_number.trim(),
      department: conversionForm.department.trim()
    };

    if (conversionForm.email.trim()) {
      payload.email = conversionForm.email.trim();
    }

    try {
      const response = await apiFetch(
        `${API}/api/enquiries/${convertingEnquiry.id}/convert`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data?.detail || "Unable to convert enquiry into a student.");
      }

      setConvertModalOpen(false);
      setConvertingEnquiry(null);
      setNotice(`${data.full_name || "Student"} was added to Student Management successfully.`);
      await Promise.all([loadEnquiries(), loadStudents("")]);
    } catch (err) {
      setError(err.message || "Unable to convert enquiry.");
    } finally {
      setConvertSaving(false);
    }
  }

  const filteredEnquiries = enquiries.filter(enquiry => {
    const term = enquirySearch.trim().toLowerCase();
    const matchesSearch = !term ||
      (enquiry.full_name || "").toLowerCase().includes(term) ||
      (enquiry.mobile_number || "").toLowerCase().includes(term) ||
      (enquiry.email || "").toLowerCase().includes(term) ||
      (enquiry.course_interested || "").toLowerCase().includes(term);

    const matchesStatus = enquiryStatusFilter === "All" ||
      enquiry.status === enquiryStatusFilter;

    return matchesSearch && matchesStatus;
  });

  // CSV HELPERS

  function csvCell(value) {
    let text = value == null ? "" : String(value);

    if (/^[=+@\-]/.test(text)) {
      text = `'${text}`;
    }

    return `"${text.replace(/"/g, '""')}"`;
  }

  // Save files through the native PyWebView bridge in the desktop app.
  // In a normal browser, fall back to the standard browser download.
  async function saveBlobToDownloads(filename, blob) {
    const desktopApi = window.pywebview?.api;

    if (desktopApi && typeof desktopApi.save_file === "function") {
      const base64Data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || "");
          resolve(result.split(",")[1] || "");
        };
        reader.onerror = () => reject(
          new Error("Could not read the generated report file.")
        );
        reader.readAsDataURL(blob);
      });

      const savedPath = await desktopApi.save_file(filename, base64Data);

      if (!savedPath) {
        throw new Error("The report could not be saved to the Downloads folder.");
      }

      return savedPath;
    }

    // Browser fallback for development/testing outside the desktop app.
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();

    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    return "browser";
  }

  async function downloadCsv(filename, rows) {
    const csv = rows
      .map(row => row.map(csvCell).join(","))
      .join("\r\n");

    const blob = new Blob(["\uFEFF", csv], {
      type: "text/csv;charset=utf-8;"
    });

    return await saveBlobToDownloads(filename, blob);
  }

  // EXPORT SELECTED REPORT

  async function exportSelectedReport() {
    if (!studentReport) return;
    setError("");
    setNotice("");

    const rows = [[
      "Student Name", "Roll Number", "Total Days",
      "Present Days", "Absent Days", "Late Days",
      "Attendance Percentage", "Attendance Date", "Status",
      "Check-In", "Check-Out", "Working Hours", "Remarks"
    ]];

    const records = studentReport.records || [];

    if (records.length === 0) {
      rows.push([
        studentReport.student_name,
        studentReport.roll_number,
        studentReport.total_days,
        studentReport.present_days,
        studentReport.absent_days,
        studentReport.late_days,
        studentReport.attendance_percentage,
        "", "", "", "", "", ""
      ]);
    } else {
      records.forEach(record => rows.push([
        studentReport.student_name,
        studentReport.roll_number,
        studentReport.total_days,
        studentReport.present_days,
        studentReport.absent_days,
        studentReport.late_days,
        studentReport.attendance_percentage,
        record.date,
        record.status,
        record.check_in_time || "",
        record.check_out_time || "",
        record.working_hours || calculateWorkingHours(
          record.check_in_time,
          record.check_out_time
        ),
        record.remarks || ""
      ]));
    }

    const safeRoll = String(
      studentReport.roll_number || "student"
    ).replace(/[^a-z0-9_-]/gi, "_");

    try {
      const savedPath = await downloadCsv(
        `attendance_report_${safeRoll}.csv`,
        rows
      );
      setNotice(
        savedPath === "browser"
          ? "Selected student's report download was requested by the browser."
          : `Report saved successfully: ${savedPath}`
      );
    } catch (err) {
      setError(err.message || "Unable to save the selected student's report.");
    }
  }

  // EXPORT ALL REPORTS
  // EXPORT SELECTED REPORT AS PDF

async function exportSelectedReportPdf() {
  if (!studentReport) {
    setError("Please select a student report first.");
    return;
  }

  try {
    const doc = new jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4"
    });

    const selectedStudent = students.find(
      student => String(student.id) === String(reportStudentId)
    );

    const records = studentReport.records || [];

    const courseTitle = selectedStudent?.course_title || "â€”";

    // REPORT TITLE

    doc.setFont("helvetica", "bold");
    doc.setFontSize(20);
    doc.text("AIT Campus360", 14, 18);

    doc.setFontSize(15);
    doc.text("Student Attendance Report", 14, 28);

    // STUDENT DETAILS

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);

    doc.text(
      `Student Name: ${studentReport.student_name || "â€”"}`,
      14,
      40
    );

    doc.text(
      `Roll Number: ${studentReport.roll_number || "â€”"}`,
      14,
      47
    );

    doc.text(
      `Course Title: ${courseTitle}`,
      14,
      54
    );

    // ATTENDANCE SUMMARY

    autoTable(doc, {
      startY: 62,

      head: [[
        "Total Days",
        "Present",
        "Absent",
        "Late",
        "Attendance Percentage"
      ]],

      body: [[
        studentReport.total_days ?? 0,
        studentReport.present_days ?? 0,
        studentReport.absent_days ?? 0,
        studentReport.late_days ?? 0,
        `${Number(
          studentReport.attendance_percentage || 0
        ).toFixed(2)}%`
      ]],

      theme: "grid",

      styles: {
        fontSize: 10,
        cellPadding: 4
      },

      headStyles: {
        fillColor: [48, 55, 90]
      }
    });

    // ATTENDANCE HISTORY

    const historyRows = records.map(record => [
      record.date || record.attendance_date || "â€”",
      record.status || "â€”",
      formatTime(record.check_in_time),
      formatTime(record.check_out_time),
      record.working_hours || calculateWorkingHours(
        record.check_in_time,
        record.check_out_time
      ),
      record.remarks || "â€”"
    ]);

    autoTable(doc, {
      startY: (doc.lastAutoTable?.finalY || 62) + 10,

      head: [[
        "Date",
        "Status",
        "Check-In",
        "Check-Out",
        "Working Hours",
        "Remarks"
      ]],

      body: historyRows.length
        ? historyRows
        : [["â€”", "No records", "â€”", "â€”", "â€”", "â€”"]],

      theme: "striped",

      styles: {
        fontSize: 9,
        cellPadding: 3
      },

      headStyles: {
        fillColor: [48, 55, 90]
      },

      didDrawPage: () => {
        const pageNumber = doc.internal.getCurrentPageInfo().pageNumber;
        const pageCount = doc.internal.getNumberOfPages();

        doc.setFontSize(8);
        doc.setFont("helvetica", "normal");

        doc.text(
          `Generated by AIT Campus360 | Page ${pageNumber} of ${pageCount}`,
          14,
          doc.internal.pageSize.getHeight() - 8
        );
      }
    });

    // DOWNLOAD PDF

    const safeRoll = String(
      studentReport.roll_number || "student"
    ).replace(/[^a-z0-9_-]/gi, "_");

    const filename = `attendance_report_${safeRoll}.pdf`;
    const savedPath = await saveBlobToDownloads(filename, doc.output("blob"));

    setNotice(
      savedPath === "browser"
        ? "Student attendance PDF download was requested by the browser."
        : `PDF saved successfully: ${savedPath}`
    );
    setError("");

  } catch (err) {
    console.error("PDF export error:", err);
    setError(err.message || "Unable to generate or save the PDF report.");
  }
}

  async function exportAllReports() {
    setError("");
    setNotice("");

    try {
      const [studentsResponse, attendanceResponse] = await Promise.all([
        apiFetch(`${API}/api/students`),
        apiFetch(`${API}/api/attendance/`)
      ]);

      if (!studentsResponse.ok) {
        throw new Error("Could not retrieve student list.");
      }

      if (!attendanceResponse.ok) {
        throw new Error("Could not retrieve attendance records.");
      }

      const allStudents = await studentsResponse.json();
      const allAttendance = await attendanceResponse.json();

      const recordsByStudent = new Map();

      allAttendance.forEach(record => {
        const key = String(record.student_id);

        if (!recordsByStudent.has(key)) {
          recordsByStudent.set(key, []);
        }

        recordsByStudent.get(key).push(record);
      });

      const rows = [[
        "Student Name", "Roll Number", "Department",
        "Course Title", "Total Days", "Present Days", "Absent Days",
        "Late Days", "Attendance Percentage", "Attendance Date",
        "Status", "Check-In", "Check-Out", "Working Hours", "Remarks"
      ]];

      allStudents.forEach(student => {
        const records = recordsByStudent.get(String(student.id)) || [];

        const present = records.filter(
          r => r.status === "Present"
        ).length;

        const absent = records.filter(
          r => r.status === "Absent"
        ).length;

        const late = records.filter(
          r => r.status === "Late"
        ).length;

        const totalDays = records.length;

        const percentage = totalDays
          ? Number((((present + late) / totalDays) * 100).toFixed(2))
          : 0;

        const base = [
          student.full_name,
          student.roll_number,
          student.department,
          student.course_title || "",
          totalDays,
          present,
          absent,
          late,
          percentage
        ];

        if (!records.length) {
          rows.push([...base, "", "", "", "", "", ""]);
        } else {
          records.forEach(record => rows.push([
            ...base,
            record.attendance_date,
            record.status,
            record.check_in_time || "",
            record.check_out_time || "",
            record.working_hours || calculateWorkingHours(
              record.check_in_time,
              record.check_out_time
            ),
            record.remarks || ""
          ]));
        }
      });

      if (!allStudents.length) {
        throw new Error("There are no students to export.");
      }

      const savedPath = await downloadCsv(
        "all_students_attendance_report.csv",
        rows
      );

      setNotice(
        savedPath === "browser"
          ? `All-student report download requested (${allStudents.length} students).`
          : `All-student report saved: ${savedPath}`
      );
    } catch (err) {
      setError(err.message || "Unable to export reports.");
    }
  }

  // EXPORT MONTHLY ATTENDANCE REPORT (EXCEL-COMPATIBLE CSV)

  async function exportMonthlyAttendanceReport() {
    if (!monthlyReportMonth) {
      setError("Please select a month first.");
      return;
    }

    setMonthlyReportLoading(true);
    setError("");
    setNotice("");

    try {
      const [studentsResponse, attendanceResponse] = await Promise.all([
        apiFetch(`${API}/api/students`),
        apiFetch(`${API}/api/attendance/`)
      ]);

      if (!studentsResponse.ok) {
        throw new Error("Could not retrieve the student list.");
      }
      if (!attendanceResponse.ok) {
        throw new Error("Could not retrieve attendance records.");
      }

      const allStudents = await studentsResponse.json();
      const allAttendance = await attendanceResponse.json();
      const monthRecords = allAttendance.filter(record =>
        String(record.attendance_date || record.date || "").slice(0, 7) === monthlyReportMonth
      );

      if (!allStudents.length) {
        throw new Error("There are no students available for this report.");
      }

      const rows = [[
        `Monthly Attendance Report - ${monthlyReportMonth}`,
        "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""
      ], [
        "Student Name", "Roll Number", "Department",
        "Course Title", "Total Recorded Days", "Present Days", "Absent Days",
        "Late Days", "Attendance Percentage", "Attendance Date", "Status",
        "Check-In", "Check-Out", "Working Hours", "Remarks"
      ]];

      allStudents.forEach(student => {
        const records = monthRecords.filter(record =>
          String(record.student_id) === String(student.id)
        );
        const present = records.filter(record => record.status === "Present").length;
        const absent = records.filter(record => record.status === "Absent").length;
        const late = records.filter(record => record.status === "Late").length;
        const totalDays = records.length;
        const percentage = totalDays
          ? Number((((present + late) / totalDays) * 100).toFixed(2))
          : 0;
        const summary = [
          student.full_name, student.roll_number,
          student.department, student.course_title || "", totalDays,
          present, absent, late, percentage
        ];

        if (!records.length) {
          rows.push([...summary, "", "No attendance recorded", "", "", "", ""]);
          return;
        }

        records
          .slice()
          .sort((a, b) => String(a.attendance_date || a.date).localeCompare(String(b.attendance_date || b.date)))
          .forEach(record => rows.push([
            ...summary,
            record.attendance_date || record.date || "",
            record.status || "",
            record.check_in_time || "",
            record.check_out_time || "",
            record.working_hours || calculateWorkingHours(record.check_in_time, record.check_out_time),
            record.remarks || ""
          ]));
      });

      const safeMonth = monthlyReportMonth.replace(/[^0-9-]/g, "_");
      const savedPath = await downloadCsv(
        `monthly_attendance_report_${safeMonth}.csv`,
        rows
      );
      setNotice(
        savedPath === "browser"
          ? `Monthly report download requested for ${monthlyReportMonth}.`
          : `Monthly report saved: ${savedPath}`
      );
    } catch (err) {
      setError(err.message || "Unable to download the monthly attendance report.");
    } finally {
      setMonthlyReportLoading(false);
    }
  }

  // INITIAL LOADING AND SEARCH EFFECTS

  useEffect(() => {
    if (token && !authLoading) {
      loadStudents("");
    }
  }, [token, authLoading]);

  useEffect(() => {
    if (!token || authLoading) return;

    const timer = setTimeout(() => loadStudents(search), 250);

    return () => clearTimeout(timer);
  }, [search, token, authLoading]);

  // ATTENDANCE PAGE LOADING

  useEffect(() => {
    if (!token || authLoading) return;

    if (activePage === "attendance") {
      loadStudents("");
      loadAttendance();
    }
  }, [activePage, attendanceDate, token, authLoading]);

  // DASHBOARD PAGE LOADING

  useEffect(() => {
    if (!token || authLoading) return;

    if (activePage === "dashboard") {
      loadStudents("");
      loadAnalytics();
      loadLowAttendance();
    }

    if (activePage === "lowAttendance") {
      loadStudents("");
      loadLowAttendance();
    }
  }, [activePage, token, authLoading]);

  // ENQUIRY PAGE LOADING

  useEffect(() => {
    if (!token || authLoading) return;

    if (activePage === "enquiries") {
      loadEnquiries();
    }
  }, [activePage, token, authLoading]);

  // REPORT PAGE LOADING

  useEffect(() => {
    if (!token || authLoading) return;

    if (activePage === "reports" && reportStudentId) {
      loadStudentReport(reportStudentId);
    }
  }, [activePage, reportStudentId, token, authLoading]);

  // DASHBOARD BASIC CALCULATIONS

  const total = students.length;

  const departments = useMemo(
    () => new Set(students.map(s => s.department)).size,
    [students]
  );

  const attendanceByStudent = useMemo(() => {
    const result = {};

    attendanceRecords.forEach(record => {
      result[record.student_id] = record;
    });

    return result;
  }, [attendanceRecords]);

  const presentCount = attendanceRecords.filter(
    record => record.status === "Present"
  ).length;

  const absentCount = attendanceRecords.filter(
    record => record.status === "Absent"
  ).length;

  const lateCount = attendanceRecords.filter(
    record => record.status === "Late"
  ).length;

  // ADVANCED DASHBOARD ANALYTICS

  const today = getToday();

  const todayRecords = analyticsRecords.filter(
    record => record.attendance_date === today
  );

  const todayPresent = todayRecords.filter(
    record => record.status === "Present"
  ).length;

  const todayAbsent = todayRecords.filter(
    record => record.status === "Absent"
  ).length;

  const todayLate = todayRecords.filter(
    record => record.status === "Late"
  ).length;

  const todayAttendancePercentage = todayRecords.length
    ? Number(
        (
          ((todayPresent + todayLate) / todayRecords.length) * 100
        ).toFixed(2)
      )
    : 0;

  // PIE CHART DATA

  const attendanceChartData = [
    { name: "Present", value: todayPresent },
    { name: "Absent", value: todayAbsent },
    { name: "Late", value: todayLate }
  ];

  const chartColors = ["#22c55e", "#ef4444", "#3b82f6"];

  // WEEKLY ATTENDANCE TREND

  const weeklyTrend = Array.from({ length: 7 }, (_, index) => {
    const day = new Date();

    day.setDate(day.getDate() - (6 - index));

    const dateString = getDateString(day);

    const records = analyticsRecords.filter(
      record => record.attendance_date === dateString
    );

    return {
      day: day.toLocaleDateString("en-IN", {
        weekday: "short"
      }),
      Present: records.filter(
        r => r.status === "Present"
      ).length,
      Absent: records.filter(
        r => r.status === "Absent"
      ).length,
      Late: records.filter(
        r => r.status === "Late"
      ).length
    };
  });

  // LOW ATTENDANCE STUDENTS (AUTHORITATIVE BACKEND CALCULATION)

  const lowAttendanceStudents = lowAttendanceData.alerts || [];

  const filteredLowAttendanceStudents = lowAttendanceStudents.filter(student => {
    const term = lowAttendanceSearch.trim().toLowerCase();
    const matchesSearch = !term ||
      student.student_name.toLowerCase().includes(term) ||
      student.roll_number.toLowerCase().includes(term) ||
      (student.department || "").toLowerCase().includes(term) ||
      (student.course_title || "").toLowerCase().includes(term);

    const matchesLevel = lowAttendanceFilter === "All" ||
      student.alert_level === lowAttendanceFilter;

    return matchesSearch && matchesLevel;
  });

  // STUDENT FORM HELPERS

  function openAdd() {
    setEditing(null);

    setForm({
      roll_number: "",
      full_name: "",
      email: "",
      department: "Computer Science",
      course_title: ""
    });

    setModalOpen(true);
  }

  function openEdit(student) {
    setEditing(student);

    setForm({
      roll_number: student.roll_number,
      full_name: student.full_name,
      email: student.email,
      department: student.department,
      course_title: student.course_title || ""
    });

    setModalOpen(true);
  }

  // SAVE STUDENT

  async function saveStudent(event) {
    event.preventDefault();

    setError("");
    setNotice("");

    const payload = {
      ...form,
      roll_number: form.roll_number.trim(),
      full_name: form.full_name.trim(),
      email: form.email.trim(),
      department: form.department.trim(),
      course_title: form.course_title.trim()
    };

    if (payload.course_title.length < 2) {
      setError("Please enter a course title (at least 2 characters).");
      return;
    }

    const url = editing
      ? `${API}/api/students/${editing.id}`
      : `${API}/api/students`;

    try {
      const response = await apiFetch(url, {
        method: editing ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });

      const data = response.status === 204
        ? null
        : await response.json();

      if (!response.ok) {
        throw new Error(data?.detail || "Unable to save student.");
      }

      setModalOpen(false);

      setNotice(
        editing
          ? "Student updated successfully."
          : "Student added successfully."
      );

      await loadStudents(search);

      if (activePage === "dashboard") {
        await loadAnalytics();
      }
    } catch (err) {
      setError(err.message);
    }
  }

 
  // DELETE STUDENT

  async function deleteStudent(student) {
    if (!window.confirm(
      `Delete ${student.full_name} (${student.roll_number})?`
    )) return;

    setError("");
    setNotice("");

    try {
      const response = await apiFetch(
        `${API}/api/students/${student.id}`,
        { method: "DELETE" }
      );

      if (!response.ok) {
        let message = "Unable to delete student.";

        try {
          const data = await response.json();
          message = data?.detail || message;
        } catch {
          // Keep the default error message if response is not JSON.
        }

        throw new Error(message);
      }

      setNotice("Student deleted successfully.");

      await loadStudents(search);

      if (activePage === "dashboard") {
        await loadAnalytics();
      }
    } catch (err) {
      setError(
        err.message === "Failed to fetch"
          ? "Unable to connect to the server. Please check your connection."
          : err.message || "Unable to delete student."
      );
    }
  }

  // MARK ATTENDANCE

  async function markAttendance(student) {
    const status = attendanceStatus[student.id] || "Present";
    const remarks = attendanceRemarks[student.id] || "";

    setMarkingId(student.id);
    setError("");
    setNotice("");

    try {
      const response = await apiFetch(`${API}/api/attendance/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          student_id: student.id,
          attendance_date: attendanceDate,
          status,
          remarks: remarks.trim() || null
        })
      });

      const data = await response.json();

      if (response.status === 409) {
        throw new Error(
          "Attendance is already marked for this student on this date."
        );
      }

      if (!response.ok) {
        throw new Error(data?.detail || "Unable to mark attendance.");
      }

      setNotice(`Attendance marked for ${student.full_name}.`);

      await loadAttendance();

      if (activePage === "dashboard") {
        await loadAnalytics();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setMarkingId(null);
    }
  }

  // CHECK-IN

  async function handleCheckIn(student) {
    const status = attendanceStatus[student.id] || "Present";

    if (status === "Absent") {
      await markAttendance(student);
      return;
    }

    setMarkingId(student.id);
    setError("");
    setNotice("");

    try {
      const response = await apiFetch(
        `${API}/api/attendance/check-in`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            student_id: student.id,
            attendance_date: attendanceDate,
            status
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.detail || "Unable to check in.");
      }

      setNotice(`${student.full_name} checked in successfully.`);

      await loadAttendance();
      await loadAnalytics();
    } catch (err) {
      setError(err.message || "Unable to check in.");
    } finally {
      setMarkingId(null);
    }
  }

  // CHECK-OUT

  async function handleCheckOut(student) {
    setMarkingId(student.id);
    setError("");
    setNotice("");

    try {
      const response = await apiFetch(
        `${API}/api/attendance/check-out`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            student_id: student.id,
            attendance_date: attendanceDate
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.detail || "Unable to check out.");
      }

      setNotice(
        `${student.full_name} checked out successfully. Working hours: ${data.working_hours || "Calculated"}.`
      );

      await loadAttendance();
      await loadAnalytics();
    } catch (err) {
      setError(err.message || "Unable to check out.");
    } finally {
      setMarkingId(null);
    }
  }

  // OPEN ATTENDANCE EDIT

  function openAttendanceEdit(record) {
    setAttendanceEditing(record);

    setAttendanceEditForm({
      status: record.status || "Present",
      remarks: record.remarks || "",
      check_in_time: toDateTimeLocal(record.check_in_time),
      check_out_time: toDateTimeLocal(record.check_out_time)
    });

    setAttendanceEditOpen(true);
    setError("");
    setNotice("");
  }

  // SAVE ATTENDANCE EDIT

  async function saveAttendanceEdit(event) {
    event.preventDefault();

    if (!attendanceEditing) return;

    const checkIn = attendanceEditForm.check_in_time;
    const checkOut = attendanceEditForm.check_out_time;

    if (checkOut && !checkIn) {
      setError("Please enter check-in time before check-out time.");
      return;
    }

    if (checkIn && checkOut && new Date(checkOut) < new Date(checkIn)) {
      setError("Check-out time cannot be earlier than check-in time.");
      return;
    }

  
const payload = {
  status: attendanceEditForm.status,
  remarks: attendanceEditForm.remarks.trim() || null,
  check_in_time: checkIn || null,
  check_out_time: checkOut || null
};


    setAttendanceSaving(true);
    setError("");
    setNotice("");

    try {
      const response = await apiFetch(
        `${API}/api/attendance/${attendanceEditing.id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(payload)
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.detail || "Unable to update attendance.");
      }

      setAttendanceEditOpen(false);
      setAttendanceEditing(null);

      setNotice("Attendance record updated successfully.");

      await loadAttendance();
      await loadAnalytics();

      if (activePage === "reports" && reportStudentId) {
        await loadStudentReport(reportStudentId);
      }
    } catch (err) {
      setError(err.message || "Unable to update attendance.");
    } finally {
      setAttendanceSaving(false);
    }
  }

  // DELETE ATTENDANCE

  async function deleteAttendance(record) {
    const confirmed = window.confirm(
      `Delete attendance record for ${record.student_name} on ${record.attendance_date}? This action cannot be undone.`
    );

    if (!confirmed) return;

    setError("");
    setNotice("");

    try {
      const response = await apiFetch(
        `${API}/api/attendance/${record.id}`,
        { method: "DELETE" }
      );

      if (!response.ok) {
        const data = await response.json();

        throw new Error(data?.detail || "Unable to delete attendance.");
      }

      setNotice("Attendance record deleted successfully.");

      await loadAttendance();
      await loadAnalytics();

      if (activePage === "reports" && reportStudentId) {
        await loadStudentReport(reportStudentId);
      }
    } catch (err) {
      setError(err.message || "Unable to delete attendance.");
    }
  }

  // NOTICE COMPONENT

  function renderNotice() {
    return (
      <>
        {notice && (
          <div className="notice success">
            <CheckCircle2 size={17} />
            {notice}

            <button onClick={() => setNotice("")}>
              <X size={15} />
            </button>
          </div>
        )}

        {error && (
          <div className="notice error">
            <AlertCircle size={17} />
            {error}

            <button onClick={() => setError("")}>
              <X size={15} />
            </button>
          </div>
        )}
      </>
    );
  }

    const pageTitle = activePage === "billing"
    ? "Billing & Payments"
    : activePage === "excel"
      ? "Excel Data Management"
      : activePage === "enquiries"
        ? "Student Enquiries"
        : activePage === "students"
          ? "Students"
          : activePage === "attendance"
            ? "Attendance"
            : activePage === "reports"
              ? "Reports & Analytics"
              : activePage === "ai"
                ? "AI Assistant"
                : activePage === "lowAttendance"
                  ? "Low Attendance Alerts"
                  : "Dashboard";

  // LOGIN LOADING SCREEN

  if (authLoading) {
    return (
      <div style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        background: "#0b1020",
        color: "white",
        fontFamily: "Arial"
      }}>
        Checking admin session...
      </div>
    );
  }

  // ADMIN LOGIN SCREEN

  if (!token) {
    return (
      <div style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        background: "linear-gradient(135deg, #0b1020, #17133b)",
        padding: "20px",
        fontFamily: "Arial"
      }}>
        <form
          onSubmit={handleLogin}
          style={{
            width: "100%",
            maxWidth: "400px",
            padding: "35px",
            borderRadius: "18px",
            background: "#171e32",
            color: "white",
            boxShadow: "0 20px 60px rgba(0,0,0,0.4)"
          }}
        >
          <div style={{
            textAlign: "center",
            marginBottom: "28px"
          }}>
            <img
              src="https://i.postimg.cc/145xcs6m/images.jpg"
              alt="AIT Logo"
              style={{
                width: "75px",
                height: "75px",
                objectFit: "cover",
                borderRadius: "15px"
              }}
            />

            <h2>AIT Campus360</h2>

            <p style={{ color: "#aab3c8", fontSize: "13px" }}>
              ADMIN SECURE LOGIN
            </p>
          </div>

          <label style={{
            display: "block",
            marginBottom: "8px"
          }}>
            Username
          </label>

          <input
            type="text"
            required
            value={loginUsername}
            onChange={e => setLoginUsername(e.target.value)}
            placeholder="Enter admin username"
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "13px",
              marginBottom: "20px",
              borderRadius: "8px",
              border: "1px solid #39445f",
              background: "#0e1628",
              color: "white"
            }}
          />

          <label style={{
            display: "block",
            marginBottom: "8px"
          }}>
            Password
          </label>

          <input
            type="password"
            required
            value={loginPassword}
            onChange={e => setLoginPassword(e.target.value)}
            placeholder="Enter admin password"
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "13px",
              marginBottom: "20px",
              borderRadius: "8px",
              border: "1px solid #39445f",
              background: "#0e1628",
              color: "white"
            }}
          />

          {loginError && (
            <p style={{
              color: "#ff7777",
              fontSize: "13px",
              marginBottom: "15px"
            }}>
              {loginError}
            </p>
          )}

          <button
            type="submit"
            disabled={loginLoading}
            style={{
              width: "100%",
              padding: "14px",
              border: "none",
              borderRadius: "8px",
              background: "#7865ed",
              color: "white",
              fontWeight: "bold",
              cursor: "pointer"
            }}
          >
            {loginLoading ? "Signing in..." : "Sign In"}
          </button>

          <p style={{
            textAlign: "center",
            color: "#8995ad",
            fontSize: "12px",
            marginTop: "22px"
          }}>
            SMART INSTITUTE MANAGEMENT SYSTEM
          </p>
        </form>
      </div>
    );
  }

  // MAIN APPLICATION

  return (
    <div className="app-shell">

      {/* SIDEBAR */}

      <aside className="sidebar">
        <div className="brand">
          <img
            src="https://i.postimg.cc/145xcs6m/images.jpg"
            alt="AIT Campus360 Logo"
            className="brand-logo"
          />

          <div>
            <strong>AIT Campus360</strong>
            <span>SMART INSTITUTE MANAGEMENT SYSTEM</span>
          </div>
        </div>

        <div className="nav-label">WORKSPACE</div>

        <button
          className={`nav-item ${activePage === "students" ? "active" : ""}`}
          onClick={() => setActivePage("students")}
        >
          <Users size={18} /> Student Management
        </button>

        <button
          className={`nav-item ${activePage === "enquiries" ? "active" : ""}`}
          onClick={() => setActivePage("enquiries")}
        >
          <ClipboardList size={18} /> Student Enquiries
        </button>

        <button
          className={`nav-item ${activePage === "dashboard" ? "active" : ""}`}
          onClick={() => setActivePage("dashboard")}
        >
          <LayoutDashboard size={18} /> Dashboard
        </button>

        <button
          className={`nav-item ${activePage === "attendance" ? "active" : ""}`}
          onClick={() => setActivePage("attendance")}
        >
          <BookOpen size={18} /> Attendance
        </button>

        <button
          className={`nav-item ${activePage === "lowAttendance" ? "active" : ""}`}
          onClick={() => setActivePage("lowAttendance")}
        >
          <AlertCircle size={18} /> Low Attendance Alerts
        </button>

        <button
          className={`nav-item ${activePage === "reports" ? "active" : ""}`}
          onClick={() => setActivePage("reports")}
        >
          <FileText size={18} /> Reports &amp; Analytics
        </button>

        <button
          className={`nav-item ${activePage === "ai" ? "active" : ""}`}
          onClick={() => setActivePage("ai")}
        >
          <Bot size={18} /> AI Assistant
        </button>

        <button
          className={`nav-item ${activePage === "billing" ? "active" : ""}`}
          onClick={() => setActivePage("billing")}
        >
          <ReceiptText size={18} /> Billing & Payments
        </button>

        <button
          className={`nav-item ${activePage === "excel" ? "active" : ""}`}
          onClick={() => setActivePage("excel")}
        >
          <FileSpreadsheet size={18} /> Excel Data Management
        </button>

        <div className="sidebar-bottom">
          <div className="ai-card">
            <div className="ai-icon"><Bot size={18} /></div>
            <b>Agentic AI</b>
            <p>Your attendance intelligence assistant is now available.</p>
            <span>LANGGRAPH MODULE</span>
          </div>

          <div className="version">AIT CAMPUS360 Â· PHASE 04</div>
        </div>
      </aside>

      {/* MAIN CONTENT */}

      <main className="main">
        <header className="topbar">
          <div className="crumb">
            Workspace <span>/</span><b>{pageTitle}</b>
          </div>

          <div className="top-right">
            <span className="status-dot"></span>
            API-connected app

            <span style={{ marginLeft: "10px" }}>
              {adminUsername}
            </span>

            <button
              className="secondary-btn"
              onClick={handleLogout}
              style={{ marginLeft: "12px" }}
            >
              <LogOut size={16} /> Logout
            </button>

            <div className="avatar">A</div>
          </div>
        </header>

        <section className="content">

          {/* STUDENT ENQUIRIES PAGE */}

          {activePage === "enquiries" && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">ADMISSION MANAGEMENT Â· PHASE 05</div>
                  <h1>Student Enquiries</h1>
                  <p>Record prospective students, manage follow-ups and convert confirmed admissions.</p>
                </div>
                <button className="primary-btn" onClick={openAddEnquiry}>
                  <Plus size={18} /> Add enquiry
                </button>
              </div>

              {renderNotice()}

              <div className="stats-grid">
                <div className="stat-card">
                  <div className="stat-icon purple"><ClipboardList size={19} /></div>
                  <div className="stat-label">Total enquiries</div>
                  <div className="stat-value">{enquiries.length}</div>
                  <div className="stat-foot">All recorded enquiries</div>
                </div>
                <div className="stat-card">
                  <div className="stat-icon blue"><RefreshCw size={19} /></div>
                  <div className="stat-label">Follow-ups</div>
                  <div className="stat-value">{enquiries.filter(item => item.status === "Follow-up").length}</div>
                  <div className="stat-foot">Need further contact</div>
                </div>
                <div className="stat-card">
                  <div className="stat-icon green"><CheckCircle2 size={19} /></div>
                  <div className="stat-label">Joined</div>
                  <div className="stat-value">{enquiries.filter(item => item.status === "Joined").length}</div>
                  <div className="stat-foot">Confirmed admissions</div>
                </div>
                <div className="stat-card">
                  <div className="stat-icon purple"><Users size={19} /></div>
                  <div className="stat-label">Converted to students</div>
                  <div className="stat-value">{enquiries.filter(item => item.joined_student_id).length}</div>
                  <div className="stat-foot">Student profiles created</div>
                </div>
              </div>

              <section className="table-card">
                <div className="table-heading">
                  <div>
                    <h2>Enquiry register</h2>
                    <p>Search and manage prospective student details.</p>
                  </div>
                  <button className="icon-btn" onClick={loadEnquiries} disabled={enquiryLoading} title="Refresh enquiries">
                    <RefreshCw size={17} />
                  </button>
                </div>

                <div className="toolbar" style={{ gap: "12px", flexWrap: "wrap" }}>
                  <div className="search-box" style={{ flex: "1 1 280px" }}>
                    <Search size={17} />
                    <input
                      value={enquirySearch}
                      onChange={event => setEnquirySearch(event.target.value)}
                      placeholder="Search name, mobile, email or course..."
                    />
                  </div>
                  <select
                    value={enquiryStatusFilter}
                    onChange={event => setEnquiryStatusFilter(event.target.value)}
                    style={{ minWidth: "170px" }}
                  >
                    <option value="All">All statuses</option>
                    <option value="Enquiry">Enquiry</option>
                    <option value="Follow-up">Follow-up</option>
                    <option value="Joined">Joined</option>
                    <option value="Not Joined">Not Joined</option>
                  </select>
                  <span className="result-count">{filteredEnquiries.length} records</span>
                </div>

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>PROSPECTIVE STUDENT</th>
                        <th>CONTACT</th>
                        <th>QUALIFICATION</th>
                        <th>COURSE</th>
                        <th>ENQUIRY DATE</th>
                        <th>STATUS</th>
                        <th>ACTIONS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {enquiryLoading ? (
                        <tr><td colSpan="7" className="empty">Loading enquiries...</td></tr>
                      ) : filteredEnquiries.length === 0 ? (
                        <tr>
                          <td colSpan="7" className="empty">
                            <div className="empty-icon"><ClipboardList size={24} /></div>
                            <b>No enquiries found</b>
                            <span>Add a new enquiry or change your search filters.</span>
                          </td>
                        </tr>
                      ) : filteredEnquiries.map(enquiry => (
                        <tr key={enquiry.id}>
                          <td>
                            <div className="student-cell">
                              <div className="student-avatar">
                                {String(enquiry.full_name || "Student").trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase()}
                              </div>
                              <div>
                                <b>{enquiry.full_name}</b>
                                <div className="email-cell">{enquiry.email || "No email provided"}</div>
                              </div>
                            </div>
                          </td>
                          <td>{enquiry.mobile_number || "â€”"}</td>
                          <td>{enquiry.qualification || "â€”"}</td>
                          <td><span className="year-pill">{enquiry.course_interested || "â€”"}</span></td>
                          <td>{enquiry.enquiry_date || "â€”"}</td>
                          <td>
                            <span
                              className={`attendance-pill ${
                                enquiry.status === "Joined" ? "present" :
                                enquiry.status === "Not Joined" ? "absent" :
                                enquiry.status === "Follow-up" ? "late" : ""
                              }`}
                            >
                              {enquiry.status || "Enquiry"}
                            </span>
                            {enquiry.status === "Not Joined" && enquiry.not_joined_reason && (
                              <div className="email-cell" title={enquiry.not_joined_reason}>
                                {enquiry.not_joined_reason}
                              </div>
                            )}
                            {enquiry.joined_student_id && (
                              <div className="email-cell">Student ID: {enquiry.joined_student_id}</div>
                            )}
                          </td>
                          <td>
                            <div className="actions">
                              {enquiry.status === "Joined" && !enquiry.joined_student_id && (
                                <button
                                  className="action-btn"
                                  title="Convert to student"
                                  onClick={() => openConvertEnquiry(enquiry)}
                                >
                                  <UserPlus size={16} />
                                </button>
                              )}
                              <button
                                className="action-btn"
                                title="Edit enquiry"
                                onClick={() => openEditEnquiry(enquiry)}
                                disabled={Boolean(enquiry.joined_student_id)}
                              >
                                <Pencil size={16} />
                              </button>
                              <button
                                className="action-btn danger-btn"
                                title="Delete enquiry"
                                onClick={() => deleteEnquiry(enquiry)}
                                disabled={Boolean(enquiry.joined_student_id)}
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="table-footer">
                  Student Enquiry &amp; Admission Management
                  <span>Joined enquiries can be converted into student profiles.</span>
                </div>
              </section>
            </>
          )}

          {/* STUDENTS PAGE */}

          {activePage === "students" && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">CAMPUS MANAGEMENT</div>
                  <h1>Student Management</h1>
                  <p>
                    Manage student profiles and academic information in one place.
                  </p>
                </div>

                <button className="primary-btn" onClick={openAdd}>
                  <Plus size={18} /> Add student
                </button>
              </div>

              <div className="stats-grid">
                <div className="stat-card">
                  <div className="stat-icon purple"><Users size={19} /></div>
                  <div className="stat-label">Students in results</div>
                  <div className="stat-value">{total}</div>
                  <div className="stat-foot">Matching current search</div>
                </div>

                <div className="stat-card">
                  <div className="stat-icon blue"><BookOpen size={19} /></div>
                  <div className="stat-label">Departments</div>
                  <div className="stat-value">{departments}</div>
                  <div className="stat-foot">In current results</div>
                </div>

                <div className="stat-card">
                  <div className="stat-icon green"><Activity size={19} /></div>
                  <div className="stat-label">Database status</div>
                  <div className="stat-value status-value">Connected</div>
                  <div className="stat-foot">
                    <span className="status-dot"></span> MySQL via FastAPI
                  </div>
                </div>
              </div>

              {renderNotice()}

              <section className="table-card">
                <div className="table-heading">
                  <div>
                    <h2>Student directory</h2>
                    <p>Student records stored in your MySQL database</p>
                  </div>

                  <button
                    className="icon-btn"
                    onClick={() => loadStudents()}
                    title="Refresh"
                  >
                    <RefreshCw size={17} />
                  </button>
                </div>

                <div className="toolbar">
                  <div className="search-box">
                    <Search size={17} />

                    <input
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                      placeholder="Search name, roll number, email, department or course title..."
                    />
                  </div>

                  <span className="result-count">{total} records</span>
                </div>

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>STUDENT</th>
                        <th>ROLL NUMBER</th>
                        <th>DEPARTMENT</th>
                        <th>COURSE TITLE</th>
                        <th>EMAIL</th>
                        <th className="actions-head">ACTIONS</th>
                      </tr>
                    </thead>

                    <tbody>
                      {loading ? (
                        <tr>
                          <td colSpan="6" className="empty">
                            Loading student records...
                          </td>
                        </tr>
                      ) : students.length === 0 ? (
                        <tr>
                          <td colSpan="6" className="empty">
                            <div className="empty-icon"><Users size={24} /></div>
                            <b>No students found</b>
                            <span>Add your first student or change the search.</span>
                          </td>
                        </tr>
                      ) : students.map(student => (
                        <tr key={student.id}>
                          <td>
                            <div className="student-cell">
                              <div className="student-avatar">
                                {String(student.full_name || student.student_name || "Student").trim().split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join("").toUpperCase()}
                              </div>
                              <b>{student.full_name}</b>
                            </div>
                          </td>

                          <td><span className="roll">{student.roll_number}</span></td>
                          <td>{student.department}</td>
                          <td><span className="year-pill">{student.course_title || "â€”"}</span></td>
                          <td className="email-cell">{student.email}</td>

                          <td>
                            <div className="actions">
                              <button className="action-btn" title="Edit" onClick={() => openEdit(student)}>
                                <Pencil size={16} />
                              </button>

                              <button className="action-btn danger-btn" title="Delete" onClick={() => deleteStudent(student)}>
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="table-footer">
                  Phase 1 Â· Student CRUD module
                  <span>Data is saved in MySQL</span>
                </div>
              </section>
            </>
          )}

          {/* ATTENDANCE PAGE */}

          {activePage === "attendance" && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">DAILY CLASS RECORDS</div>
                  <h1>Attendance Management</h1>
                  <p>Mark and review daily student attendance.</p>
                </div>

                <button className="primary-btn" onClick={loadAttendance}>
                  <RefreshCw size={17} /> Refresh records
                </button>
              </div>

              <div className="attendance-date-card">
                <div>
                  <div className="stat-label">SELECT ATTENDANCE DATE</div>
                  <h2>Daily attendance</h2>
                  <p>Choose a date to view or mark student attendance.</p>
                </div>

                <label className="date-input">
                  <CalendarCheck size={18} />

                  <input
                    type="date"
                    value={attendanceDate}
                    onChange={e => setAttendanceDate(e.target.value)}
                  />
                </label>
              </div>

              <div className="stats-grid attendance-stats">
                <div className="stat-card">
                  <div className="stat-icon green"><CheckCircle2 size={19} /></div>
                  <div className="stat-label">Present</div>
                  <div className="stat-value">{presentCount}</div>
                  <div className="stat-foot">Marked present</div>
                </div>

                <div className="stat-card">
                  <div className="stat-icon purple"><ClipboardCheck size={19} /></div>
                  <div className="stat-label">Absent</div>
                  <div className="stat-value">{absentCount}</div>
                  <div className="stat-foot">Marked absent</div>
                </div>

                <div className="stat-card">
                  <div className="stat-icon blue"><Activity size={19} /></div>
                  <div className="stat-label">Late</div>
                  <div className="stat-value">{lateCount}</div>
                  <div className="stat-foot">Marked late</div>
                </div>
              </div>

              {renderNotice()}

              <section className="table-card">
                <div className="table-heading">
                  <div>
                    <h2>Student attendance list</h2>
                    <p>
                      {attendanceRecords.length} of {students.length} students marked for {attendanceDate}
                    </p>
                  </div>

                  <button className="icon-btn" onClick={loadAttendance} title="Refresh">
                    <RefreshCw size={17} />
                  </button>
                </div>

                <div className="table-wrap">
                  <table className="attendance-table">
                    <thead>
                      <tr>
                        <th>STUDENT</th>
                        <th>ROLL NUMBER</th>
                        <th>STATUS</th>
                        <th>CHECK-IN</th>
                        <th>CHECK-OUT</th>
                        <th>WORKING HOURS</th>
                        <th>REMARKS</th>
                        <th>ACTION</th>
                      </tr>
                    </thead>

                    <tbody>
                      {attendanceLoading || loading ? (
                        <tr>
                          <td colSpan="8" className="empty">Loading attendance...</td>
                        </tr>
                      ) : students.length === 0 ? (
                        <tr>
                          <td colSpan="8" className="empty">
                            <b>No students registered</b>
                          </td>
                        </tr>
                      ) : students.map(student => {
                        const record = attendanceByStudent[student.id];

                        const selectedStatus =
                          attendanceStatus[student.id] || "Present";

                        const isBusy = markingId === student.id;

                        const isAbsent = record?.status === "Absent" ||
                          (!record && selectedStatus === "Absent");

                        const hasCheckedIn = Boolean(record?.check_in_time);
                        const hasCheckedOut = Boolean(record?.check_out_time);

                        return (
                          <tr key={student.id}>
                            <td>
                              <div className="student-cell">
                                <div className="student-avatar">
                                  {String(student.full_name || student.student_name || "Student").trim().split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join("").toUpperCase()}
                                </div>
                                <b>{student.student_name}</b>
                              </div>
                            </td>

                            <td><span className="roll">{student.roll_number}</span></td>

                            <td>
                              {record ? (
                                <span className={`attendance-pill ${record.status.toLowerCase()}`}>
                                  {record.status}
                                </span>
                              ) : (
                                <select
                                  className="attendance-select"
                                  value={selectedStatus}
                                  onChange={e => setAttendanceStatus({
                                    ...attendanceStatus,
                                    [student.id]: e.target.value
                                  })}
                                >
                                  <option value="Present">Present</option>
                                  <option value="Absent">Absent</option>
                                  <option value="Late">Late</option>
                                </select>
                              )}
                            </td>

                            <td>{formatTime(record?.check_in_time)}</td>
                            <td>{formatTime(record?.check_out_time)}</td>

                            <td>
                              {record?.working_hours || calculateWorkingHours(
                                record?.check_in_time,
                                record?.check_out_time
                              )}
                            </td>

                            <td>
                              {record ? record.remarks || "â€”" : (
                                <input
                                  className="remarks-input"
                                  value={attendanceRemarks[student.id] || ""}
                                  onChange={e => setAttendanceRemarks({
                                    ...attendanceRemarks,
                                    [student.id]: e.target.value
                                  })}
                                  placeholder="Optional remarks"
                                />
                              )}
                            </td>

                            <td>
                              <div className="attendance-actions">
                                {isAbsent && record ? (
                                  <span className="saved-label">
                                    <CheckCircle2 size={14} /> Saved
                                  </span>
                                ) : !record || !hasCheckedIn ? (
                                  <button
                                    className="mark-btn"
                                    disabled={isBusy}
                                    onClick={() => handleCheckIn(student)}
                                  >
                                    {isBusy ? "Saving..." : isAbsent ? "Mark Absent" : (
                                      <><LogIn size={15} /> Check In</>
                                    )}
                                  </button>
                                ) : !hasCheckedOut ? (
                                  <button
                                    className="mark-btn checkout-btn"
                                    disabled={isBusy}
                                    onClick={() => handleCheckOut(student)}
                                  >
                                    {isBusy ? "Saving..." : <><LogOut size={15} /> Check Out</>}
                                  </button>
                                ) : (
                                  <span className="saved-label">
                                    <CheckCircle2 size={14} /> Completed
                                  </span>
                                )}

                                {record && (
                                  <>
                                    <button
                                      className="action-btn"
                                      title="Edit attendance"
                                      onClick={() => openAttendanceEdit(record)}
                                    >
                                      <Pencil size={15} />
                                    </button>

                                    <button
                                      className="action-btn danger-btn"
                                      title="Delete attendance"
                                      onClick={() => deleteAttendance(record)}
                                    >
                                      <Trash2 size={15} />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="table-footer">
                  Phase 3 Â· Check-in / Check-out
                  <span>Times and working hours are saved through FastAPI</span>
                </div>
              </section>
            </>
          )}

          {/* LOW ATTENDANCE ALERTS PAGE */}

          {activePage === "lowAttendance" && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">STUDENT PERFORMANCE MONITORING</div>
                  <h1>Low Attendance Alerts</h1>
                  <p>Identify students below the attendance threshold using live MySQL records.</p>
                </div>

                <button
                  className="primary-btn"
                  onClick={() => loadLowAttendance()}
                  disabled={lowAttendanceLoading}
                >
                  <RefreshCw size={17} className={lowAttendanceLoading ? "spin" : ""} />
                  {lowAttendanceLoading ? "Refreshing..." : "Refresh alerts"}
                </button>
              </div>

              {renderNotice()}

              {lowAttendanceError && (
                <div className="notice error">
                  <AlertCircle size={17} /> {lowAttendanceError}
                  <button onClick={() => setLowAttendanceError("")}><X size={15} /></button>
                </div>
              )}

              <div className="stats-grid dashboard-stats">
                <div className="stat-card">
                  <div className="stat-icon purple"><Users size={19} /></div>
                  <div className="stat-label">Students evaluated</div>
                  <div className="stat-value">{lowAttendanceData.total_students_evaluated}</div>
                  <div className="stat-foot">Students with attendance records</div>
                </div>
                <div className="stat-card">
                  <div className="stat-icon red"><AlertCircle size={19} /></div>
                  <div className="stat-label">Low attendance</div>
                  <div className="stat-value">{lowAttendanceData.low_attendance_count}</div>
                  <div className="stat-foot">Below {lowAttendanceThreshold}%</div>
                </div>
                <div className="stat-card">
                  <div className="stat-icon blue"><ClipboardCheck size={19} /></div>
                  <div className="stat-label">No attendance records</div>
                  <div className="stat-value">{(lowAttendanceData.students_without_records || []).length}</div>
                  <div className="stat-foot">Need attendance entry</div>
                </div>
              </div>

              <section className="table-card">
                <div className="table-heading">
                  <div>
                    <h2>Alert settings</h2>
                    <p>Change the percentage used to identify low attendance.</p>
                  </div>
                  <AlertCircle size={22} />
                </div>
                <div className="toolbar" style={{ flexWrap: "wrap", gap: "12px" }}>
                  <label style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    Attendance threshold
                    <select
                      value={lowAttendanceThreshold}
                      onChange={e => {
                        const value = Number(e.target.value);
                        setLowAttendanceThreshold(value);
                        loadLowAttendance(value);
                      }}
                    >
                      <option value={50}>50%</option>
                      <option value={60}>60%</option>
                      <option value={65}>65%</option>
                      <option value={70}>70%</option>
                      <option value={75}>75%</option>
                      <option value={80}>80%</option>
                      <option value={85}>85%</option>
                      <option value={90}>90%</option>
                      <option value={95}>95%</option>
                    </select>
                  </label>
                  <span className="result-count">Critical: below 50% Â· Warning: 50% to below threshold</span>
                </div>
              </section>

              <section className="table-card low-attendance-card">
                <div className="table-heading">
                  <div>
                    <h2>Students requiring attention</h2>
                    <p>{lowAttendanceData.low_attendance_count} students are below the selected threshold.</p>
                  </div>
                  <span className="alert-count">{lowAttendanceData.low_attendance_count} alerts</span>
                </div>

                <div className="toolbar" style={{ flexWrap: "wrap" }}>
                  <div className="search-box">
                    <Search size={17} />
                    <input
                      value={lowAttendanceSearch}
                      onChange={e => setLowAttendanceSearch(e.target.value)}
                      placeholder="Search student, roll number, department or course..."
                    />
                  </div>
                  <select
                    value={lowAttendanceFilter}
                    onChange={e => setLowAttendanceFilter(e.target.value)}
                    aria-label="Filter alert level"
                  >
                    <option value="All">All alert levels</option>
                    <option value="Critical">Critical</option>
                    <option value="Warning">Warning</option>
                  </select>
                </div>

                {lowAttendanceLoading ? (
                  <div className="empty">Loading low attendance alerts...</div>
                ) : filteredLowAttendanceStudents.length === 0 ? (
                  <div className="chart-empty">
                    <CheckCircle2 size={30} />
                    <b>{lowAttendanceStudents.length === 0 ? "No low attendance alerts" : "No matching students"}</b>
                    <span>{lowAttendanceStudents.length === 0 ? `All students with recorded attendance are at or above ${lowAttendanceThreshold}%.` : "Try changing your search or alert filter."}</span>
                  </div>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>STUDENT</th>
                          <th>ROLL NUMBER</th>
                          <th>DEPARTMENT / COURSE</th>
                          <th>TOTAL DAYS</th>
                          <th>PRESENT</th>
                          <th>ABSENT</th>
                          <th>LATE</th>
                          <th>ATTENDANCE</th>
                          <th>ALERT</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredLowAttendanceStudents.map(student => (
                          <tr key={student.student_id}>
                            <td>
                              <div className="student-cell">
                                <div className="student-avatar">
                                  {student.student_name.split(" ").map(x => x[0]).slice(0, 2).join("").toUpperCase()}
                                </div>
                                <b>{student.student_name}</b>
                              </div>
                            </td>
                            <td><span className="roll">{student.roll_number}</span></td>
                            <td>{student.department}<br /><span className="email-cell">{student.course_title || "â€”"}</span></td>
                            <td>{student.total_days}</td>
                            <td>{student.present_days}</td>
                            <td>{student.absent_days}</td>
                            <td>{student.late_days}</td>
                            <td><span className="low-percentage">{Number(student.attendance_percentage).toFixed(2)}%</span></td>
                            <td><span className="low-status">{student.alert_level}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="table-footer">
                  Calculated by the FastAPI low-attendance endpoint
                  <span>Present + Late count as attended</span>
                </div>
              </section>

              {(lowAttendanceData.students_without_records || []).length > 0 && (
                <section className="table-card">
                  <div className="table-heading">
                    <div>
                      <h2>Students without attendance records</h2>
                      <p>These students are not included in the percentage calculation yet.</p>
                    </div>
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead><tr><th>STUDENT</th><th>ROLL NUMBER</th></tr></thead>
                      <tbody>
                        {lowAttendanceData.students_without_records.map(student => (
                          <tr key={student.student_id}>
                            <td>{student.student_name}</td>
                            <td><span className="roll">{student.roll_number}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="table-footer">Mark these students Present, Absent or Late on applicable working days.</div>
                </section>
              )}
            </>
          )}

          {/* REPORTS PAGE */}

          {activePage === "reports" && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">ATTENDANCE INSIGHTS</div>
                  <h1>Reports &amp; Analytics</h1>
                  <p>
                    View individual student attendance summaries and daily history.
                  </p>
                </div>

                <div className="report-actions">
                  <button className="secondary-btn" onClick={exportAllReports}>
                    <Download size={17} /> Export all students
                  </button>

                 <button
  className="primary-btn"
  onClick={exportSelectedReportPdf}
  disabled={!studentReport || reportLoading}
>
  <FileText size={17} /> Download PDF
</button>

                  <button
                    className="icon-btn"
                    onClick={() => loadStudentReport()}
                    disabled={!reportStudentId || reportLoading}
                    title="Refresh report"
                  >
                    <RefreshCw size={17} />
                  </button>
                </div>
              </div>

              {renderNotice()}

              <section className="table-card report-selector-card">
                <div className="table-heading">
                  <div>
                    <h2>Monthly attendance report</h2>
                    <p>Download all students' attendance records for the selected month as a CSV file that opens in Excel.</p>
                  </div>
                  <CalendarCheck size={22} />
                </div>

                <div className="report-actions">
                  <label className="report-select-label">
                    SELECT MONTH
                    <input
                      className="report-student-select"
                      type="month"
                      value={monthlyReportMonth}
                      max={getToday().slice(0, 7)}
                      onChange={event => setMonthlyReportMonth(event.target.value)}
                    />
                  </label>
                  <button
                    className="primary-btn"
                    onClick={exportMonthlyAttendanceReport}
                    disabled={!monthlyReportMonth || monthlyReportLoading}
                  >
                    <Download size={17} />
                    {monthlyReportLoading ? "Preparing report..." : "Download monthly report"}
                  </button>
                </div>
                <p className="report-empty">Includes student details, monthly attendance totals, percentage, daily status, check-in/check-out times and remarks. Students with no recorded attendance in that month are included with zero recorded days.</p>
              </section>

              <section className="table-card report-selector-card">
                <div className="table-heading">
                  <div>
                    <h2>Student attendance report</h2>
                    <p>Select a student to retrieve their report from the API.</p>
                  </div>

                  <FileText size={22} />
                </div>

                <label className="report-select-label">
                  SELECT STUDENT

                  <select
                    className="report-student-select"
                    value={reportStudentId}
                    onChange={e => setReportStudentId(e.target.value)}
                  >
                    <option value="">Choose a student</option>

                    {students.map(student => (
                      <option key={student.id} value={student.id}>
                        {student.full_name} â€” {student.roll_number}
                      </option>
                    ))}
                  </select>
                </label>

                {students.length === 0 && !loading && (
                  <p className="report-empty">
                    No students are available. Add a student before viewing a report.
                  </p>
                )}
              </section>

              {reportLoading ? (
                <section className="table-card">
                  <div className="empty">Loading attendance report...</div>
                </section>
              ) : studentReport && (
                <>
                  <div className="report-student-heading">
                    <div>
                      <span className="eyebrow">STUDENT REPORT</span>
                      <h2>{studentReport.student_name}</h2>
                      <p>Roll number: {studentReport.roll_number}</p>
                    </div>

                    <div className="report-percentage">
                      <strong>
                        {Number(studentReport.attendance_percentage || 0).toFixed(2)}%
                      </strong>
                      <span>Attendance percentage</span>
                    </div>
                  </div>

                  <div className="stats-grid report-stats">
                    <div className="stat-card">
                      <div className="stat-icon blue"><CalendarCheck size={19} /></div>
                      <div className="stat-label">Total days recorded</div>
                      <div className="stat-value">{studentReport.total_days}</div>
                    </div>

                    <div className="stat-card">
                      <div className="stat-icon green"><CheckCircle2 size={19} /></div>
                      <div className="stat-label">Present</div>
                      <div className="stat-value">{studentReport.present_days}</div>
                    </div>

                    <div className="stat-card">
                      <div className="stat-icon purple"><ClipboardCheck size={19} /></div>
                      <div className="stat-label">Absent</div>
                      <div className="stat-value">{studentReport.absent_days}</div>
                    </div>

                    <div className="stat-card">
                      <div className="stat-icon blue"><Activity size={19} /></div>
                      <div className="stat-label">Late</div>
                      <div className="stat-value">{studentReport.late_days}</div>
                    </div>
                  </div>

                  {Number(studentReport.attendance_percentage || 0) < 75 && (
                    <div className="notice error">
                      <AlertCircle size={17} />
                      Low attendance warning: this student's attendance is below 75%.
                    </div>
                  )}

                  <section className="table-card">
                    <div className="table-heading">
                      <div>
                        <h2>Attendance history</h2>
                        <p>Recorded attendance dates and remarks for this student.</p>
                      </div>

                      <TrendingUp size={21} />
                    </div>

                    <div className="table-wrap">
                      <table className="attendance-table">
                        <thead>
                          <tr>
                            <th>DATE</th>
                            <th>STATUS</th>
                            <th>CHECK-IN</th>
                            <th>CHECK-OUT</th>
                            <th>WORKING HOURS</th>
                            <th>REMARKS</th>
                            <th>ACTIONS</th>
                          </tr>
                        </thead>

                        <tbody>
                          {!studentReport.records?.length ? (
                            <tr>
                              <td colSpan="7" className="empty">
                                No attendance records found for this student.
                              </td>
                            </tr>
                          ) : studentReport.records.map((record, index) => (
                            <tr key={record.id || `${record.date}-${index}`}>
                              <td>{record.date}</td>

                              <td>
                                <span className={`attendance-pill ${(record.status || "").toLowerCase()}`}>
                                  {record.status}
                                </span>
                              </td>

                              <td>{formatTime(record.check_in_time)}</td>
                              <td>{formatTime(record.check_out_time)}</td>

                              <td>
                                {record.working_hours || calculateWorkingHours(
                                  record.check_in_time,
                                  record.check_out_time
                                )}
                              </td>

                              <td>{record.remarks || "â€”"}</td>

                              <td>
                                <div className="attendance-actions">
                                  <button
                                    className="action-btn"
                                    title="Edit attendance"
                                    onClick={() => openAttendanceEdit({
                                      ...record,
                                      id: record.id,
                                      student_name: studentReport.student_name,
                                      attendance_date: record.date
                                    })}
                                  >
                                    <Pencil size={15} />
                                  </button>

                                  <button
                                    className="action-btn danger-btn"
                                    title="Delete attendance"
                                    onClick={() => deleteAttendance({
                                      ...record,
                                      id: record.id,
                                      student_name: studentReport.student_name,
                                      attendance_date: record.date
                                    })}
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="table-footer">
                      Phase 3 Â· Reports &amp; Analytics
                      <span>Report data is retrieved from FastAPI</span>
                    </div>
                  </section>
                </>
              )}
            </>
          )}

          {/* ADVANCED DASHBOARD */}

          {activePage === "dashboard" && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">CAMPUS OVERVIEW Â· PHASE 04</div>
                  <h1>Analytics Dashboard</h1>
                  <p>
                    Monitor student attendance, performance and daily activity.
                  </p>
                </div>

                <button
                  className="primary-btn"
                  onClick={() => {
                    loadStudents("");
                    loadAnalytics();
                    loadLowAttendance();
                  }}
                  disabled={analyticsLoading}
                >
                  <RefreshCw
                    size={17}
                    className={analyticsLoading ? "spin" : ""}
                  />
                  {analyticsLoading ? "Refreshing..." : "Refresh dashboard"}
                </button>
              </div>

              {renderNotice()}

              {/* OVERVIEW CARDS */}

              <div className="stats-grid dashboard-stats">
                <div className="stat-card">
                  <div className="stat-icon purple">
                    <Users size={19} />
                  </div>
                  <div className="stat-label">Registered students</div>
                  <div className="stat-value">{total}</div>
                  <div className="stat-foot">Total student records</div>
                </div>

                <div className="stat-card">
                  <div className="stat-icon green">
                    <CheckCircle2 size={19} />
                  </div>
                  <div className="stat-label">Present today</div>
                  <div className="stat-value">{todayPresent}</div>
                  <div className="stat-foot">Marked present</div>
                </div>

                <div className="stat-card">
                  <div className="stat-icon purple">
                    <ClipboardCheck size={19} />
                  </div>
                  <div className="stat-label">Absent today</div>
                  <div className="stat-value">{todayAbsent}</div>
                  <div className="stat-foot">Marked absent</div>
                </div>

                <div className="stat-card">
                  <div className="stat-icon blue">
                    <Activity size={19} />
                  </div>
                  <div className="stat-label">Late today</div>
                  <div className="stat-value">{todayLate}</div>
                  <div className="stat-foot">Marked late</div>
                </div>
              </div>

              {/* ATTENDANCE PERCENTAGE */}

              <section className="table-card dashboard-percentage-card">
                <div className="dashboard-percentage-info">
                  <div>
                    <div className="eyebrow">TODAY'S PERFORMANCE</div>
                    <h2>Overall attendance percentage</h2>
                    <p>
                      Calculated from today's recorded attendance.
                      Late students are counted as attended.
                    </p>
                  </div>

                  <div className="dashboard-percentage-value">
                    {todayAttendancePercentage.toFixed(2)}%
                  </div>
                </div>

                <div className="percentage-track">
                  <div
                    className="percentage-fill"
                    style={{
                      width: `${todayAttendancePercentage}%`
                    }}
                  />
                </div>

                <div className="percentage-footer">
                  <span>
                    {todayRecords.length} attendance records today
                  </span>
                  <span>
                    {total} registered students
                  </span>
                </div>
              </section>

              {/* CHARTS */}

              <div className="dashboard-chart-grid">

                {/* PIE CHART */}

                <section className="table-card dashboard-chart-card">
                  <div className="table-heading">
                    <div>
                      <h2>Attendance distribution</h2>
                      <p>Today's Present, Absent and Late records</p>
                    </div>
                    <Activity size={21} />
                  </div>

                  {analyticsLoading ? (
                    <div className="chart-empty">
                      Loading attendance chart...
                    </div>
                  ) : todayRecords.length === 0 ? (
                    <div className="chart-empty">
                      <CalendarCheck size={30} />
                      <b>No attendance data today</b>
                      <span>Mark attendance to display the chart.</span>
                    </div>
                  ) : (
                    <div className="chart-container">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={attendanceChartData}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={65}
                            outerRadius={105}
                            paddingAngle={4}
                            label
                          >
                            {attendanceChartData.map((entry, index) => (
                              <Cell
                                key={entry.name}
                                fill={chartColors[index]}
                              />
                            ))}
                          </Pie>

                          <Tooltip />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </section>

                {/* WEEKLY BAR CHART */}

                <section className="table-card dashboard-chart-card">
                  <div className="table-heading">
                    <div>
                      <h2>Weekly attendance trend</h2>
                      <p>Daily attendance activity over the last 7 days</p>
                    </div>
                    <TrendingUp size={21} />
                  </div>

                  {analyticsLoading ? (
                    <div className="chart-empty">
                      Loading weekly trend...
                    </div>
                  ) : (
                    <div className="chart-container">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={weeklyTrend}
                          margin={{
                            top: 15,
                            right: 10,
                            left: -15,
                            bottom: 5
                          }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="#27334b"
                          />

                          <XAxis
                            dataKey="day"
                            stroke="#aab3c8"
                          />

                          <YAxis
                            allowDecimals={false}
                            stroke="#aab3c8"
                          />

                          <Tooltip />
                          <Legend />

                          <Bar
                            dataKey="Present"
                            fill="#22c55e"
                            radius={[5, 5, 0, 0]}
                          />

                          <Bar
                            dataKey="Absent"
                            fill="#ef4444"
                            radius={[5, 5, 0, 0]}
                          />

                          <Bar
                            dataKey="Late"
                            fill="#3b82f6"
                            radius={[5, 5, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </section>
              </div>

              {/* LOW ATTENDANCE ALERTS */}

              <section className="table-card low-attendance-card">
                <div className="table-heading">
                  <div>
                    <h2>
                      <AlertCircle
                        size={19}
                        style={{
                          display: "inline",
                          marginRight: "8px",
                          color: "#ef4444"
                        }}
                      />
                      Low attendance alerts
                    </h2>

                    <p>
                      Students whose recorded attendance is below {lowAttendanceThreshold}%.
                    </p>
                  </div>

                  <span className="alert-count">
                    {lowAttendanceData.low_attendance_count} alerts
                  </span>
                </div>

                {analyticsLoading || loading || lowAttendanceLoading ? (
                  <div className="empty">
                    Loading student attendance information...
                  </div>
                ) : lowAttendanceStudents.length === 0 ? (
                  <div className="chart-empty">
                    <CheckCircle2 size={30} />
                    <b>No low attendance alerts</b>
                    <span>
                      Students with recorded attendance are meeting the {lowAttendanceThreshold}% threshold.
                    </span>
                  </div>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>STUDENT</th>
                          <th>ROLL NUMBER</th>
                          <th>COURSE</th>
                          <th>TOTAL DAYS</th>
                          <th>ATTENDANCE</th>
                          <th>STATUS</th>
                        </tr>
                      </thead>

                      <tbody>
                        {lowAttendanceStudents.slice(0, 10).map(student => (
                          <tr key={student.student_id}>
                            <td>
                              <div className="student-cell">
                                <div className="student-avatar">
                                  {student.student_name.split(" ").map(x => x[0]).slice(0, 2).join("").toUpperCase()}
                                </div>
                                <b>{student.student_name}</b>
                              </div>
                            </td>

                            <td>
                              <span className="roll">
                                {student.roll_number}
                              </span>
                            </td>

                            <td>{student.course_title || "â€”"}</td>

                            <td>{student.total_days}</td>

                            <td>
                              <span className="low-percentage">
                                {Number(student.attendance_percentage).toFixed(2)}%
                              </span>
                            </td>

                            <td>
                              <span className="low-status">
                                {student.alert_level}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="table-footer">
                  Attendance monitoring
                  <span>Present + Late count as attended</span>
                </div>
              </section>

              {/* QUICK ACTION */}

              <section className="table-card">
                <div className="table-heading">
                  <div>
                    <h2>Quick actions</h2>
                    <p>Continue managing your student attendance system.</p>
                  </div>
                </div>

                <div className="dashboard-action">
                  <p>
                    Manage student records, mark daily attendance or review individual reports.
                  </p>

                  <button
                    className="primary-btn"
                    onClick={() => setActivePage("attendance")}
                  >
                    <CalendarCheck size={17} />
                    Open attendance
                  </button>

                  <button
                    className="secondary-btn"
                    onClick={() => setActivePage("lowAttendance")}
                    style={{ marginLeft: "10px" }}
                  >
                    <AlertCircle size={17} />
                    View all alerts
                  </button>
                </div>
              </section>
            </>
          )}

          {/* AI ASSISTANT */}

          {activePage === "ai" && (
            <AIChat
              token={token}
              onUnauthorized={handleLogout}
            />
          )}

          {/* EXCEL DATA MANAGEMENT */}

          {activePage === "excel" && (
            <ExcelDataManagement
              token={token}
              onUnauthorized={handleLogout}
            />
          )}

          {/* BILLING & PAYMENTS */}

          {activePage === "billing" && (
            <BillingPage
              token={token}
              onUnauthorized={handleLogout}
            />
          )}

          <div className="footer-note">
            AIT Campus360 - Student Attendance Management System
            <span>Built with React Â· FastAPI Â· MySQL Â· LangGraph Â· Recharts</span>
          </div>
        </section>
      </main>

      {/* ADD / EDIT ENQUIRY MODAL */}

      {enquiryModalOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={event => {
            if (event.target === event.currentTarget && !enquirySaving) {
              setEnquiryModalOpen(false);
            }
          }}
        >
          <form className="modal" onSubmit={saveEnquiry}>
            <div className="modal-head">
              <div>
                <div className="eyebrow">{editingEnquiry ? "UPDATE ENQUIRY" : "NEW ADMISSION ENQUIRY"}</div>
                <h2>{editingEnquiry ? "Edit enquiry" : "Add student enquiry"}</h2>
                <p>Enter the prospective student's contact and course details.</p>
              </div>
              <button type="button" className="icon-btn" disabled={enquirySaving} onClick={() => setEnquiryModalOpen(false)}>
                <X size={18} />
              </button>
            </div>

            <div className="form-grid">
              <label>
                Full name
                <input required minLength="2" maxLength="120" value={enquiryForm.full_name}
                  onChange={event => setEnquiryForm({ ...enquiryForm, full_name: event.target.value })}
                  placeholder="Prospective student's full name" />
              </label>
              <label>
                Qualification
                <input required minLength="2" maxLength="120" value={enquiryForm.qualification}
                  onChange={event => setEnquiryForm({ ...enquiryForm, qualification: event.target.value })}
                  placeholder="e.g. 12th, BCA, Diploma" />
              </label>
              <label>
                Mobile number
                <input required minLength="7" maxLength="20" value={enquiryForm.mobile_number}
                  onChange={event => setEnquiryForm({ ...enquiryForm, mobile_number: event.target.value })}
                  placeholder="Enter mobile number" />
              </label>
              <label>
                Email address (optional)
                <input type="email" value={enquiryForm.email}
                  onChange={event => setEnquiryForm({ ...enquiryForm, email: event.target.value })}
                  placeholder="student@example.com" />
              </label>
              <label>
                Course interested
                <input required minLength="2" maxLength="150" value={enquiryForm.course_interested}
                  onChange={event => setEnquiryForm({ ...enquiryForm, course_interested: event.target.value })}
                  placeholder="e.g. Python Full Stack" />
              </label>
              <label>
                Enquiry date
                <input type="date" value={enquiryForm.enquiry_date}
                  onChange={event => setEnquiryForm({ ...enquiryForm, enquiry_date: event.target.value })} />
              </label>

              {editingEnquiry && (
                <label>
                  Enquiry status
                  <select value={enquiryForm.status}
                    onChange={event => setEnquiryForm({ ...enquiryForm, status: event.target.value })}>
                    <option value="Enquiry">Enquiry</option>
                    <option value="Follow-up">Follow-up</option>
                    <option value="Joined">Joined</option>
                    <option value="Not Joined">Not Joined</option>
                  </select>
                </label>
              )}

              {editingEnquiry && enquiryForm.status === "Not Joined" && (
                <label>
                  Reason for not joining
                  <input required value={enquiryForm.not_joined_reason}
                    onChange={event => setEnquiryForm({ ...enquiryForm, not_joined_reason: event.target.value })}
                    placeholder="Enter reason" />
                </label>
              )}

              <label className="full-field">
                Remarks
                <textarea rows="3" maxLength="500" value={enquiryForm.remarks}
                  onChange={event => setEnquiryForm({ ...enquiryForm, remarks: event.target.value })}
                  placeholder="Add follow-up notes or other details..." />
              </label>
            </div>

            <div className="modal-actions">
              <button type="button" className="secondary-btn" disabled={enquirySaving} onClick={() => setEnquiryModalOpen(false)}>
                Cancel
              </button>
              <button className="primary-btn" type="submit" disabled={enquirySaving}>
                {enquirySaving ? "Saving..." : editingEnquiry ? "Save changes" : "Create enquiry"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CONVERT ENQUIRY TO STUDENT MODAL */}

      {convertModalOpen && convertingEnquiry && (
        <div
          className="modal-backdrop"
          onMouseDown={event => {
            if (event.target === event.currentTarget && !convertSaving) {
              setConvertModalOpen(false);
            }
          }}
        >
          <form className="modal" onSubmit={convertEnquiry}>
            <div className="modal-head">
              <div>
                <div className="eyebrow">ADMISSION CONFIRMED</div>
                <h2>Convert to student</h2>
                <p>
                  Create a student profile for <b>{convertingEnquiry.full_name}</b>.
                  Enquiry details will be reused automatically.
                </p>
              </div>
              <button type="button" className="icon-btn" disabled={convertSaving} onClick={() => setConvertModalOpen(false)}>
                <X size={18} />
              </button>
            </div>

            <div className="form-grid">
              <label>
                Student name
                <input value={convertingEnquiry.full_name} disabled />
              </label>
              <label>
                Course
                <input value={convertingEnquiry.course_interested} disabled />
              </label>
              <label>
                Roll number
                <input required minLength="2" maxLength="30" value={conversionForm.roll_number}
                  onChange={event => setConversionForm({ ...conversionForm, roll_number: event.target.value })}
                  placeholder="e.g. AIT2026001" />
              </label>
              <label>
                Department
                <input required minLength="2" maxLength="100" value={conversionForm.department}
                  onChange={event => setConversionForm({ ...conversionForm, department: event.target.value })}
                  placeholder="e.g. Computer Science" />
              </label>
              <label className="full-field">
                Student email
                <input type="email" value={conversionForm.email}
                  onChange={event => setConversionForm({ ...conversionForm, email: event.target.value })}
                  placeholder="Enter email if not already recorded" />
              </label>
            </div>

            <div className="modal-actions">
              <button type="button" className="secondary-btn" disabled={convertSaving} onClick={() => setConvertModalOpen(false)}>
                Cancel
              </button>
              <button className="primary-btn" type="submit" disabled={convertSaving}>
                {convertSaving ? "Converting..." : "Create student profile"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ATTENDANCE EDIT MODAL */}

      {attendanceEditOpen && attendanceEditing && (
        <div
          className="modal-backdrop"
          onMouseDown={e => {
            if (e.target === e.currentTarget && !attendanceSaving) {
              setAttendanceEditOpen(false);
            }
          }}
        >
          <form className="modal" onSubmit={saveAttendanceEdit}>
            <div className="modal-head">
              <div>
                <div className="eyebrow">ATTENDANCE MANAGEMENT</div>
                <h2>Edit attendance</h2>
                <p>
                  Update the attendance details for <b>{attendanceEditing.student_name}</b>.
                </p>
              </div>

              <button
                type="button"
                className="icon-btn"
                disabled={attendanceSaving}
                onClick={() => setAttendanceEditOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="form-grid">
              <label>
                Attendance status

                <select
                  value={attendanceEditForm.status}
                  onChange={e => setAttendanceEditForm({
                    ...attendanceEditForm,
                    status: e.target.value
                  })}
                >
                  <option value="Present">Present</option>
                  <option value="Absent">Absent</option>
                  <option value="Late">Late</option>
                </select>
              </label>

              <label>
                Check-in time

                <input
                  type="datetime-local"
                  value={attendanceEditForm.check_in_time}
                  onChange={e => setAttendanceEditForm({
                    ...attendanceEditForm,
                    check_in_time: e.target.value
                  })}
                />
              </label>

              <label>
                Check-out time

                <input
                  type="datetime-local"
                  value={attendanceEditForm.check_out_time}
                  onChange={e => setAttendanceEditForm({
                    ...attendanceEditForm,
                    check_out_time: e.target.value
                  })}
                />
              </label>

              <label className="full-field">
                Remarks

                <textarea
                  rows="3"
                  value={attendanceEditForm.remarks}
                  onChange={e => setAttendanceEditForm({
                    ...attendanceEditForm,
                    remarks: e.target.value
                  })}
                  placeholder="Enter attendance remarks..."
                />
              </label>
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="secondary-btn"
                disabled={attendanceSaving}
                onClick={() => setAttendanceEditOpen(false)}
              >
                Cancel
              </button>

              <button
                className="primary-btn"
                type="submit"
                disabled={attendanceSaving}
              >
                {attendanceSaving ? "Updating..." : "Save changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* STUDENT ADD / EDIT MODAL */}

      {modalOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={e => {
            if (e.target === e.currentTarget) {
              setModalOpen(false);
            }
          }}
        >
          <form className="modal" onSubmit={saveStudent}>
            <div className="modal-head">
              <div>
                <div className="eyebrow">
                  {editing ? "UPDATE RECORD" : "NEW RECORD"}
                </div>

                <h2>{editing ? "Edit student" : "Add a student"}</h2>

                <p>Enter the student's academic details below.</p>
              </div>

              <button
                type="button"
                className="icon-btn"
                onClick={() => setModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="form-grid">
              <label>
                Roll number

                <input
                  required
                  minLength="2"
                  maxLength="30"
                  value={form.roll_number}
                  onChange={e => setForm({
                    ...form,
                    roll_number: e.target.value
                  })}
                  placeholder="e.g. MCA2026001"
                />
              </label>

              <label>
                Full name

                <input
                  required
                  minLength="2"
                  value={form.full_name}
                  onChange={e => setForm({
                    ...form,
                    full_name: e.target.value
                  })}
                  placeholder="Student full name"
                />
              </label>

              <label>
                Email address

                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={e => setForm({
                    ...form,
                    email: e.target.value
                  })}
                  placeholder="student@example.com"
                />
              </label>

              <label>
                Department

                <input
                  required
                  value={form.department}
                  onChange={e => setForm({
                    ...form,
                    department: e.target.value
                  })}
                  placeholder="e.g. Computer Science"
                />
              </label>

              <label className="full-field">
                Course Title

                <input
                  type="text"
                  required
                  minLength="2"
                  maxLength="150"
                  value={form.course_title}
                  onChange={e => setForm({
                    ...form,
                    course_title: e.target.value
                  })}
                  placeholder="e.g. Full Stack Development or Web Designing"
                />
              </label>
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setModalOpen(false)}
              >
                Cancel
              </button>

              <button className="primary-btn" type="submit">
                {editing ? "Save changes" : "Create student"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default App;


