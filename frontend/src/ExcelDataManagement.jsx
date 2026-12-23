import { useMemo, useState } from "react";
import {
  FileSpreadsheet, Upload, Sparkles, CheckCircle2, AlertCircle,
  Database, ShieldCheck, ArrowRight, RefreshCw, Download,
  ChevronDown, ChevronUp, FileCheck2, LoaderCircle
} from "lucide-react";

const API_URL = "http://127.0.0.1:8001";

const CATEGORY_FIELDS = {
  students: {
    label: "Students",
    required: ["roll_number", "full_name", "email"],
    fields: ["roll_number", "full_name", "email", "department", "course_title"]
  },
  enquiries: {
    label: "Student Enquiries",
    required: ["full_name", "mobile_number"],
    fields: ["full_name", "mobile_number", "email", "qualification", "interested_course", "enquiry_date", "follow_up_status"]
  },
  attendance: {
    label: "Attendance",
    required: ["roll_number", "attendance_date", "status"],
    fields: ["roll_number", "full_name", "attendance_date", "status", "check_in_time", "check_out_time", "remarks"]
  },
  fee_payments: {
    label: "Fee Payments",
    required: ["receipt_number", "roll_number", "payment_date", "amount"],
    fields: ["receipt_number", "roll_number", "student_name", "payment_date", "amount", "payment_mode", "fee_head"]
  },
  expenses: {
    label: "Expenses",
    required: ["voucher_number", "expense_date", "category", "amount"],
    fields: ["voucher_number", "expense_date", "category", "description", "amount", "paid_to", "payment_method"]
  }
};

const FIELD_LABELS = {
  roll_number: "Roll number / Register number",
  full_name: "Student / Candidate name",
  email: "Email address",
  department: "Department",
  course_title: "Course",
  mobile_number: "Mobile number",
  qualification: "Qualification",
  interested_course: "Interested course",
  enquiry_date: "Enquiry date",
  follow_up_status: "Follow-up status",
  attendance_date: "Attendance date",
  status: "Attendance status",
  check_in_time: "Check-in time",
  check_out_time: "Check-out time",
  remarks: "Remarks",
  receipt_number: "Receipt number",
  student_name: "Student name",
  payment_date: "Payment date",
  amount: "Amount",
  payment_mode: "Payment mode",
  fee_head: "Fee head",
  voucher_number: "Voucher number",
  expense_date: "Expense date",
  category: "Expense category",
  description: "Description",
  paid_to: "Paid to",
  payment_method: "Payment method"
};

const HEADER_ALIASES = {
  students: {
    roll_number: ["roll no", "roll number", "register number", "registration number", "admission number", "student id"],
    full_name: ["student name", "full name", "name", "candidate name"],
    email: ["email id", "email", "email address", "e mail"],
    department: ["department", "dept", "branch"],
    course_title: ["course", "course title", "program", "programme"]
  },
  enquiries: {
    full_name: ["candidate", "candidate name", "student name", "full name", "name"],
    mobile_number: ["mobile", "mobile number", "phone", "phone number", "contact number", "whatsapp number"],
    email: ["email", "email id", "email address"],
    qualification: ["qualification", "education", "highest qualification"],
    interested_course: ["interested course", "course interested", "course", "enquiry course"],
    enquiry_date: ["enquiry date", "inquiry date", "date"],
    follow_up_status: ["follow up status", "followup status", "status", "follow up"]
  },
  attendance: {
    roll_number: ["register number", "roll number", "roll no", "student roll", "admission number"],
    full_name: ["name", "student name", "full name"],
    attendance_date: ["date", "attendance date", "attended on"],
    status: ["attendance status", "status", "attendance"],
    check_in_time: ["in time", "check in", "check in time", "time in"],
    check_out_time: ["out time", "check out", "check out time", "time out"],
    remarks: ["remarks", "remark", "notes", "comments"]
  },
  fee_payments: {
    receipt_number: ["receipt no", "receipt number", "receipt", "receipt id"],
    roll_number: ["student roll", "roll number", "roll no", "register number"],
    student_name: ["student", "student name", "name", "full name"],
    payment_date: ["paid on", "payment date", "paid date", "date"],
    amount: ["amount received", "amount", "paid amount", "payment amount", "fees paid"],
    payment_mode: ["payment mode", "mode", "payment method", "paid by"],
    fee_head: ["fee head", "fee type", "fee category", "description"]
  },
  expenses: {
    voucher_number: ["voucher", "voucher no", "voucher number", "voucher id"],
    expense_date: ["expense date", "date", "paid on"],
    category: ["expense category", "category", "expense type"],
    description: ["details", "description", "particulars", "narration"],
    amount: ["amount inr", "amount", "expense amount", "total amount"],
    paid_to: ["paid to", "payee", "vendor", "supplier"],
    payment_method: ["payment method", "payment mode", "method", "paid by"]
  }
};

function normalizeHeader(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function autoMapHeaders(category, headers, suggested = {}) {
  const aliases = HEADER_ALIASES[category] || {};
  const validHeaders = (headers || []).filter(
    header => typeof header === "string" && header.trim().length > 0
  );
  const validHeaderSet = new Set(validHeaders);
  const result = {};
  const used = new Set();

  // Accept only suggestions that refer to a supported field and an exact
  // header in this workbook. Ignore stale or reversed backend suggestions.
  for (const [field, column] of Object.entries(suggested || {})) {
    if (
      Object.prototype.hasOwnProperty.call(aliases, field) &&
      typeof column === "string" &&
      validHeaderSet.has(column) &&
      !used.has(column)
    ) {
      result[field] = column;
      used.add(column);
    }
  }

  // Fill remaining fields using normalized header aliases.
  for (const [field, names] of Object.entries(aliases)) {
    if (result[field]) continue;
    const candidates = new Set(names.map(normalizeHeader));
    const match = validHeaders.find(header =>
      candidates.has(normalizeHeader(header)) && !used.has(header)
    );
    if (match) {
      result[field] = match;
      used.add(match);
    }
  }
  return result;
}

const styles = {
  page: { color: "#182235", fontFamily: "inherit", paddingBottom: 28 },
  heading: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap", marginBottom: 22 },
  eyebrow: { color: "#6d5ce8", fontSize: 11, fontWeight: 800, letterSpacing: 1.3, marginBottom: 7 },
  title: { margin: 0, fontSize: 27, fontWeight: 800, color: "#172033" },
  subtitle: { margin: "8px 0 0", color: "#718096", fontSize: 14, lineHeight: 1.6 },
  panel: { background: "#fff", border: "1px solid #e5eaf2", borderRadius: 16, padding: 20, marginBottom: 16, boxShadow: "0 4px 16px rgba(24,39,75,.04)" },
  panelTitle: { margin: 0, fontSize: 16, fontWeight: 800, color: "#202b40" },
  muted: { color: "#718096", fontSize: 13, lineHeight: 1.55 },
  button: { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, border: 0, borderRadius: 9, padding: "10px 15px", fontWeight: 750, fontSize: 13, cursor: "pointer" },
  primary: { background: "#6254d9", color: "#fff" },
  secondary: { background: "#f0efff", color: "#5144c7" },
  disabled: { opacity: .5, cursor: "not-allowed" },
  step: { display: "flex", alignItems: "center", gap: 10, minWidth: 0 },
  stepDot: { width: 29, height: 29, borderRadius: "50%", display: "grid", placeItems: "center", background: "#efeff5", color: "#667085", fontWeight: 800, flexShrink: 0 },
  stat: { border: "1px solid #e7ebf2", borderRadius: 12, padding: 14, background: "#fbfcff" },
  statValue: { fontSize: 25, fontWeight: 850, color: "#1d2940" },
  statLabel: { fontSize: 12, color: "#758197", marginTop: 4 },
  tableWrap: { overflowX: "auto", border: "1px solid #e8ecf3", borderRadius: 10 },
  table: { borderCollapse: "collapse", width: "100%", minWidth: 680, fontSize: 12 },
  th: { textAlign: "left", background: "#f7f8fc", padding: "10px 12px", color: "#5c6679", fontWeight: 800, borderBottom: "1px solid #e8ecf3" },
  td: { padding: "10px 12px", borderBottom: "1px solid #eef1f6", color: "#364257", verticalAlign: "top" },
  select: { width: "100%", border: "1px solid #dce2ec", borderRadius: 8, padding: "9px 10px", background: "#fff", color: "#263348", fontSize: 12 },
  badge: { display: "inline-flex", borderRadius: 30, padding: "4px 8px", background: "#f0efff", color: "#5144c7", fontSize: 10, fontWeight: 800 },
  notice: { borderRadius: 10, padding: "12px 14px", marginBottom: 15, display: "flex", gap: 9, alignItems: "flex-start", fontSize: 13, lineHeight: 1.5 },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(135px,1fr))", gap: 10 },
  actions: { display: "flex", gap: 9, flexWrap: "wrap", marginTop: 16 }
};

function getErrorMessage(data, fallback) {
  const detail = data?.detail ?? data?.message;
  if (typeof detail === "string") return detail;
  if (detail && typeof detail === "object") {
    const parts = [detail.message];
    if (detail.worksheet) parts.push(`Worksheet: ${detail.worksheet}`);
    if (detail.invalid_columns?.length) parts.push(`Invalid Excel columns: ${detail.invalid_columns.join(", ")}`);
    if (detail.invalid_fields?.length) parts.push(`Invalid database fields: ${detail.invalid_fields.join(", ")}`);
    if (detail.missing_required_fields?.length) parts.push(`Missing required fields: ${detail.missing_required_fields.join(", ")}`);
    return parts.filter(Boolean).join(" — ") || JSON.stringify(detail);
  }
  return fallback;
}

function Step({ number, label, active, complete }) {
  return (
    <div style={styles.step}>
      <div style={{ ...styles.stepDot, background: complete ? "#e7f8ef" : active ? "#efefff" : "#efeff5", color: complete ? "#16834a" : active ? "#5144c7" : "#667085" }}>
        {complete ? <CheckCircle2 size={16} /> : number}
      </div>
      <span style={{ fontSize: 12, fontWeight: 750, color: active ? "#30277e" : "#667085" }}>{label}</span>
    </div>
  );
}

export default function ExcelDataManagement({ token, onUnauthorized }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [sheets, setSheets] = useState([]);
  const [confirmed, setConfirmed] = useState(null);
  const [validation, setValidation] = useState(null);
  const [databaseReport, setDatabaseReport] = useState(null);
  const [importReport, setImportReport] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [expanded, setExpanded] = useState({});
  const [confirmImport, setConfirmImport] = useState(false);

  const configuration = useMemo(() => ({
    worksheets: sheets
      .filter(sheet => sheet.status === "analyzed" && CATEGORY_FIELDS[sheet.category])
      .map(sheet => ({
        sheet_name: sheet.sheet_name,
        category: sheet.category,
        mapping: Object.fromEntries(
          Object.entries(sheet.mapping || {}).filter(([, column]) => Boolean(column))
        )
      }))
  }), [sheets]);

  const canConfirm = configuration.worksheets.length > 0 &&
    configuration.worksheets.length === sheets.filter(s => s.status === "analyzed").length &&
    configuration.worksheets.every(sheet => {
      const required = CATEGORY_FIELDS[sheet.category].required;
      return required.every(field => Boolean(sheet.mapping[field]));
    });

  async function request(endpoint, options = {}) {
    const response = await fetch(`${API_URL}/api/excel/${endpoint}`, {
      ...options,
      headers: { ...(options.headers || {}), Authorization: `Bearer ${token}` }
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
      onUnauthorized?.();
      throw new Error("Your admin session expired. Please sign in again.");
    }
    if (!response.ok) throw new Error(getErrorMessage(data, `Request failed (${response.status}).`));
    return data;
  }

  function formData(extra = {}) {
    const body = new FormData();
    body.append("file", file);
    if (extra.confirmation_json) body.append("confirmation_json", JSON.stringify(configuration));
    if (extra.confirm_import !== undefined) body.append("confirm_import", String(extra.confirm_import));
    return body;
  }

  function resetWorkflow(nextFile) {
    setFile(nextFile);
    setPreview(null);
    setSheets([]);
    setConfirmed(null);
    setValidation(null);
    setDatabaseReport(null);
    setImportReport(null);
    setConfirmImport(false);
    setError("");
    setMessage("");
    setExpanded({});
  }

  async function analyzeWorkbook() {
    if (!file) return;
    setBusy("analyze"); setError(""); setMessage("");
    try {
      const [previewData, analysisData] = await Promise.all([
        request("preview", { method: "POST", body: formData() }),
        request("analyze", { method: "POST", body: formData() })
      ]);
      setPreview(previewData);
      setSheets((analysisData.worksheets || []).map(sheet => {
        const category = CATEGORY_FIELDS[sheet.category] ? sheet.category : "unknown";
        const headers = sheet.headers || [];
        return {
          ...sheet,
          category,
          mapping: autoMapHeaders(category, headers, sheet.mapping || {})
        };
      }));
      setMessage("Workbook read successfully. Review the detected category and column mappings for every worksheet.");
    } catch (err) {
      setError(err.message || "Unable to analyze the workbook.");
    } finally { setBusy(""); }
  }

  function updateSheet(index, patch) {
    setSheets(current => current.map((sheet, i) => {
      if (i !== index) return sheet;
      const next = { ...sheet, ...patch };
      if (Object.prototype.hasOwnProperty.call(patch, "category")) {
        next.mapping = autoMapHeaders(patch.category, next.headers || [], patch.mapping || {});
      }
      return next;
    }));
    setConfirmed(null); setValidation(null); setDatabaseReport(null); setImportReport(null);
  }

  function updateMapping(index, field, column) {
    setSheets(current => current.map((sheet, i) => {
      if (i !== index) return sheet;
      return { ...sheet, mapping: { ...sheet.mapping, [field]: column } };
    }));
    setConfirmed(null); setValidation(null); setDatabaseReport(null); setImportReport(null);
  }

  async function confirmMappings() {
    setBusy("confirm"); setError(""); setMessage("");
    try {
      const data = await request("confirm", {
        method: "POST",
        body: formData({ confirmation_json: true })
      });
      setConfirmed(data);
      setMessage(`Mappings confirmed for ${data.confirmed_worksheet_count} worksheet(s). No database records have been changed.`);
    } catch (err) { setError(err.message || "Unable to confirm mappings."); }
    finally { setBusy(""); }
  }

  async function validateWorkbook() {
    setBusy("validate"); setError(""); setMessage("");
    try {
      const data = await request("validate", { method: "POST", body: formData({ confirmation_json: true }) });
      setValidation(data); setDatabaseReport(null); setImportReport(null);
      if (data.validation_status === "passed") setMessage(`Validation passed: ${data.summary.valid_rows} valid rows and no validation errors.`);
      else setError(`Validation found ${data.summary.invalid_rows} invalid row(s). Review the worksheet errors below.`);
    } catch (err) { setError(err.message || "Unable to validate workbook."); }
    finally { setBusy(""); }
  }

  async function checkDatabase() {
    setBusy("database"); setError(""); setMessage("");
    try {
      const data = await request("database-check", { method: "POST", body: formData({ confirmation_json: true }) });
      setDatabaseReport(data); setImportReport(null);
      setMessage("Database duplicate check completed. This step only reads the database; it does not save or modify records.");
    } catch (err) { setError(err.message || "Unable to check the database."); }
    finally { setBusy(""); }
  }

  async function importWorkbook() {
    if (!confirmImport) {
      setError("Please tick the confirmation box to authorize saving this workbook to the database.");
      return;
    }
    setBusy("import"); setError(""); setMessage("");
    try {
      const data = await request("import", {
        method: "POST",
        body: formData({ confirmation_json: true, confirm_import: true })
      });
      setImportReport(data);
      setMessage("Import transaction committed successfully.");
    } catch (err) { setError(err.message || "Import failed. The backend rolls back failed transactions."); }
    finally { setBusy(""); }
  }

  const busyAny = Boolean(busy);
  const stage = importReport ? 5 : databaseReport ? 4 : validation ? 3 : confirmed ? 2 : preview ? 1 : 0;
  // The backend counts "new_student_reference" in missing_student_rows even
  // though those students are imported first in the same transaction. Only
  // block rows whose status is truly "missing_student".
  const unresolvedStudentReferences = databaseReport
    ? databaseReport.worksheets.reduce((total, sheet) => {
        const workbookReferences = (sheet.row_details || [])
          .filter(row => row.status === "new_student_reference").length;
        return total + Math.max(0, (sheet.missing_student_rows || 0) - workbookReferences);
      }, 0)
    : 0;
  const canImport = Boolean(databaseReport) &&
    databaseReport.summary.invalid_rows === 0 &&
    databaseReport.summary.unsupported_rows === 0 &&
    unresolvedStudentReferences === 0;

  return (
    <div style={styles.page}>
      <div style={styles.heading}>
        <div>
          <div style={styles.eyebrow}>DATA OPERATIONS · EXCEL INTELLIGENCE</div>
          <h1 style={styles.title}>Excel Data Management</h1>
          <p style={styles.subtitle}>Upload a workbook, review AI-assisted worksheet detection and mappings, validate the data, check existing records, and import only after your confirmation.</p>
        </div>
        <div style={{ ...styles.badge, padding: "8px 11px", fontSize: 11 }}><ShieldCheck size={14} style={{ marginRight: 5 }} /> Faculty-controlled import</div>
      </div>

      <div style={{ ...styles.panel, display: "flex", gap: 14, justifyContent: "space-between", flexWrap: "wrap" }}>
        {[
          ["1", "Upload & analyze", stage >= 1, stage === 0],
          ["2", "Confirm mappings", stage >= 2, stage === 1],
          ["3", "Validate rows", stage >= 3, stage === 2],
          ["4", "Database check", stage >= 4, stage === 3],
          ["5", "Import", stage >= 5, stage === 4]
        ].map(([number, label, complete, active]) => <Step key={number} number={number} label={label} complete={complete} active={active} />)}
      </div>

      {error && <div style={{ ...styles.notice, background: "#fff1f0", color: "#a52b25", border: "1px solid #ffd8d5" }}><AlertCircle size={17} /> <span>{error}</span></div>}
      {message && <div style={{ ...styles.notice, background: "#effaf3", color: "#176b3a", border: "1px solid #d2f0dc" }}><CheckCircle2 size={17} /> <span>{message}</span></div>}

      <section style={styles.panel}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
          <Upload size={19} color="#6254d9" />
          <h2 style={styles.panelTitle}>1. Upload Excel workbook</h2>
        </div>
        <p style={styles.muted}>Supported formats: .xlsx and .xls · Maximum file size: 10 MB · Up to 30 worksheets.</p>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginTop: 14 }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 9, border: "1px dashed #b9bfd2", borderRadius: 10, padding: "12px 15px", cursor: "pointer", background: "#fafaff", color: "#5144c7", fontWeight: 750, fontSize: 13 }}>
            <FileSpreadsheet size={18} /> Choose Excel file
            <input type="file" accept=".xlsx,.xls" hidden onChange={event => resetWorkflow(event.target.files?.[0] || null)} />
          </label>
          <span style={{ fontSize: 13, color: "#526078" }}>{file ? file.name : "No file selected"}</span>
          {file && <button type="button" style={{ ...styles.button, ...styles.secondary }} disabled={busyAny} onClick={analyzeWorkbook}>
            {busy === "analyze" ? <LoaderCircle size={15} /> : <Sparkles size={15} />} Analyze workbook
          </button>}
          {file && <button type="button" style={{ ...styles.button, background: "#f4f5f8", color: "#596579" }} disabled={busyAny} onClick={() => resetWorkflow(null)}>Clear</button>}
        </div>
        {preview && <div style={{ marginTop: 15, display: "flex", gap: 18, flexWrap: "wrap", color: "#56637a", fontSize: 12 }}>
          <span><b>{preview.worksheet_count}</b> worksheets detected</span>
          <span><b>{(preview.file_size_bytes / 1024).toFixed(1)} KB</b> workbook size</span>
          <span style={{ color: "#16834a", fontWeight: 750 }}>Preview only · Database unchanged</span>
        </div>}
      </section>

      {sheets.length > 0 && <>
        <section style={styles.panel}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
            <div>
              <h2 style={styles.panelTitle}>2. Review worksheet detection and column mapping</h2>
              <p style={styles.muted}>Columns are mapped automatically where the header is recognized. Review the suggestions and correct any uncertain match. Only mandatory fields are marked with *.</p>
            </div>
            <span style={styles.badge}>{sheets.length} worksheet(s)</span>
          </div>

          {sheets.map((sheet, index) => {
            const category = CATEGORY_FIELDS[sheet.category];
            const headers = sheet.headers || [];
            const isOpen = expanded[sheet.sheet_name] !== false;
            return (
              <div key={sheet.sheet_name} style={{ border: "1px solid #e6eaf2", borderRadius: 12, marginTop: 13, overflow: "hidden" }}>
                <button type="button" onClick={() => setExpanded(old => ({ ...old, [sheet.sheet_name]: !isOpen }))} style={{ width: "100%", border: 0, background: "#fafbfe", padding: "13px 15px", display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer", textAlign: "left" }}>
                  <span style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                    <FileSpreadsheet size={17} color="#6254d9" />
                    <b style={{ color: "#27344a", fontSize: 13 }}>{sheet.sheet_name}</b>
                    <span style={styles.badge}>{category?.label || "Category required"}</span>
                    <span style={{ color: "#7b879a", fontSize: 11 }}>Confidence: {sheet.confidence ?? 0}%</span>
                  </span>
                  {isOpen ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
                </button>
                {isOpen && <div style={{ padding: 15 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "minmax(180px,260px) 1fr", gap: 12, alignItems: "end", marginBottom: 14 }}>
                    <label style={{ fontSize: 12, fontWeight: 750, color: "#4d5a70" }}>Worksheet category
                      <select style={{ ...styles.select, marginTop: 6 }} value={sheet.category} onChange={event => updateSheet(index, { category: event.target.value, mapping: {} })}>
                        <option value="unknown">Select category…</option>
                        {Object.entries(CATEGORY_FIELDS).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
                      </select>
                    </label>
                    <span style={styles.muted}>{sheet.message || `${headers.length} columns detected. ${sheet.preview?.length || 0} preview rows shown.`}</span>
                  </div>

                  {category ? <>
                    <div style={styles.tableWrap}>
                      <table style={{ ...styles.table, minWidth: 540 }}>
                        <thead><tr><th style={styles.th}>Database field</th><th style={styles.th}>Excel column</th><th style={styles.th}>Requirement</th></tr></thead>
                        <tbody>
                          {category.fields.map(field => <tr key={field}>
                            <td style={styles.td}><b>{FIELD_LABELS[field] || field}</b></td>
                            <td style={styles.td}>
                              <select style={styles.select} value={sheet.mapping?.[field] || ""} onChange={event => updateMapping(index, field, event.target.value)}>
                                <option value="">— Not mapped —</option>
                                {headers.map(header => <option key={header} value={header}>{header}</option>)}
                              </select>
                            </td>
                            <td style={styles.td}>{category.required.includes(field) ? <span style={{ color: "#b54708", fontWeight: 800, fontSize: 11 }}>Required *</span> : <span style={{ color: "#8792a4", fontSize: 11 }}>Optional</span>}</td>
                          </tr>)}
                        </tbody>
                      </table>
                    </div>
                    {sheet.preview?.length > 0 && <details style={{ marginTop: 12 }}>
                      <summary style={{ cursor: "pointer", color: "#5144c7", fontWeight: 750, fontSize: 12 }}>View sample rows ({sheet.preview.length})</summary>
                      <div style={{ ...styles.tableWrap, marginTop: 9 }}>
                        <table style={styles.table}>
                          <thead><tr>{headers.map(header => <th key={header} style={styles.th}>{header}</th>)}</tr></thead>
                          <tbody>{sheet.preview.slice(0, 5).map((row, rowIndex) => <tr key={rowIndex}>{headers.map(header => <td key={header} style={styles.td}>{row[header] == null ? "—" : String(row[header])}</td>)}</tr>)}</tbody>
                        </table>
                      </div>
                    </details>}
                  </> : <div style={{ ...styles.notice, background: "#fff8e8", color: "#885c13", margin: 0 }}><AlertCircle size={16} /> Choose the correct category for this worksheet before continuing.</div>}
                </div>}
              </div>
            );
          })}

          <div style={styles.actions}>
            <button type="button" style={{ ...styles.button, ...styles.primary, ...(busyAny || !canConfirm ? styles.disabled : {}) }} disabled={busyAny || !canConfirm} onClick={confirmMappings}>
              {busy === "confirm" ? <LoaderCircle size={15} /> : <ShieldCheck size={15} />} Confirm mappings
            </button>
            {!canConfirm && <span style={{ ...styles.muted, alignSelf: "center" }}>Review automatic mappings and make sure every required field is mapped.</span>}
          </div>
        </section>
      </>}

      {confirmed && <section style={styles.panel}>
        <h2 style={styles.panelTitle}>3. Mapping confirmation</h2>
        <p style={styles.muted}>The server accepted the mappings. No data has been saved.</p>
        <div style={styles.grid}>
          {confirmed.worksheets.map(sheet => <div key={sheet.sheet_name} style={styles.stat}>
            <div style={{ fontWeight: 800, fontSize: 13 }}>{sheet.sheet_name}</div>
            <div style={{ color: "#16834a", fontWeight: 750, fontSize: 12, marginTop: 6 }}><CheckCircle2 size={13} style={{ verticalAlign: "middle" }} /> Mapping valid</div>
            <div style={styles.statLabel}>{sheet.mapped_fields.length} fields mapped</div>
          </div>)}
        </div>
        <div style={styles.actions}>
          <button style={{ ...styles.button, ...styles.primary, ...(busyAny ? styles.disabled : {}) }} disabled={busyAny} onClick={validateWorkbook}>
            {busy === "validate" ? <LoaderCircle size={15} /> : <FileCheck2 size={15} />} Validate complete workbook
          </button>
        </div>
      </section>}

      {validation && <section style={styles.panel}>
        <h2 style={styles.panelTitle}>4. Full workbook validation</h2>
        <p style={styles.muted}>Checks required values, email/mobile formats, dates, attendance statuses, amounts and repeated records within each worksheet.</p>
        <div style={styles.grid}>
          {[
            ["Total rows", validation.summary.total_data_rows],
            ["Valid rows", validation.summary.valid_rows],
            ["Invalid rows", validation.summary.invalid_rows],
            ["Duplicate rows", validation.summary.duplicate_rows]
          ].map(([label, value]) => <div key={label} style={styles.stat}><div style={styles.statValue}>{value}</div><div style={styles.statLabel}>{label}</div></div>)}
        </div>
        {validation.worksheets.map(sheet => <div key={sheet.sheet_name} style={{ marginTop: 14 }}>
          <b style={{ fontSize: 13 }}>{sheet.sheet_name}</b>
          <span style={{ marginLeft: 9, color: sheet.invalid_rows ? "#b54708" : "#16834a", fontSize: 12, fontWeight: 800 }}>{sheet.validation_status}</span>
          {sheet.row_errors?.length > 0 && <ul style={{ color: "#a52b25", fontSize: 12, lineHeight: 1.7 }}>{sheet.row_errors.slice(0, 10).map((row, i) => <li key={i}>Excel row {row.excel_row_number}: {row.errors.join(" ")}</li>)}</ul>}
        </div>)}
        {validation.validation_status === "passed" ? <div style={styles.actions}>
          <button style={{ ...styles.button, ...styles.primary, ...(busyAny ? styles.disabled : {}) }} disabled={busyAny} onClick={checkDatabase}>
            {busy === "database" ? <LoaderCircle size={15} /> : <Database size={15} />} Check existing database records
          </button>
        </div> : <div style={{ ...styles.notice, marginTop: 15, background: "#fff8e8", color: "#885c13" }}><AlertCircle size={16} /> Correct the Excel data or mapping, then upload the corrected workbook and run the workflow again.</div>}
      </section>}

      {databaseReport && <section style={styles.panel}>
        <h2 style={styles.panelTitle}>5. Database duplicate check</h2>
        <p style={styles.muted}>Read-only comparison with the current database. Existing records are identified; this step does not insert, update or delete anything.</p>
        <div style={styles.grid}>
          {[
            ["Total rows", databaseReport.summary.total_data_rows],
            ["New rows", databaseReport.summary.new_rows],
            ["Existing rows", databaseReport.summary.existing_rows],
            ["Possible duplicates", databaseReport.summary.possible_duplicate_rows],
            ["Student reference checks", databaseReport.summary.missing_student_rows],
            ["Invalid rows", databaseReport.summary.invalid_rows]
          ].map(([label, value]) => <div key={label} style={styles.stat}><div style={styles.statValue}>{value}</div><div style={styles.statLabel}>{label}</div></div>)}
        </div>
        {databaseReport.worksheets.map(sheet => <div key={sheet.sheet_name} style={{ marginTop: 14 }}>
          <b style={{ fontSize: 13 }}>{sheet.sheet_name}</b>
          <span style={styles.muted}> · {sheet.category}</span>
          <div style={{ fontSize: 12, color: "#637087", marginTop: 4 }}>
            New {sheet.new_rows} · Existing {sheet.existing_rows} · Possible duplicate {sheet.possible_duplicate_rows} · Student reference checks {sheet.missing_student_rows} · Invalid {sheet.invalid_rows}
          </div>
          {sheet.row_details?.length > 0 && <details style={{ marginTop: 6 }}>
            <summary style={{ cursor: "pointer", color: "#5144c7", fontSize: 12, fontWeight: 750 }}>Review rows that need attention ({sheet.row_details.length})</summary>
            <ul style={{ color: "#6b5260", fontSize: 12, lineHeight: 1.7 }}>{sheet.row_details.slice(0, 20).map((row, i) => <li key={i}>Row {row.excel_row_number}: {row.status} — {row.reason || row.errors?.join(" ")}</li>)}</ul>
          </details>}
        </div>)}

        <div style={{ ...styles.notice, background: "#f2f7ff", color: "#34547d", marginTop: 16 }}>
          <Database size={17} /> <span>Only new, valid rows are expected to be inserted. Existing duplicates are skipped by the backend. Missing student references or invalid rows must be resolved first.</span>
        </div>

        {canImport ? <>
          <label style={{ display: "flex", alignItems: "flex-start", gap: 9, marginTop: 16, fontSize: 13, color: "#344054", lineHeight: 1.5 }}>
            <input type="checkbox" checked={confirmImport} onChange={event => setConfirmImport(event.target.checked)} style={{ marginTop: 3 }} />
            I reviewed the database-check report and explicitly authorize importing this workbook into the AIT Attendance database.
          </label>
          <div style={styles.actions}>
            <button style={{ ...styles.button, background: "#16834a", color: "#fff", ...(busyAny || !confirmImport ? styles.disabled : {}) }} disabled={busyAny || !confirmImport} onClick={importWorkbook}>
              {busy === "import" ? <LoaderCircle size={15} /> : <Download size={15} />} Confirm and import to database
            </button>
          </div>
        </> : <div style={{ ...styles.notice, background: "#fff1f0", color: "#a52b25", marginTop: 15 }}><AlertCircle size={17} /> Import is not enabled because the report contains missing student references, invalid rows or unsupported rows.</div>}
      </section>}

      {importReport && <section style={{ ...styles.panel, borderColor: "#bce7cd" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 9, color: "#16834a" }}><CheckCircle2 size={21} /><h2 style={{ ...styles.panelTitle, color: "#176b3a" }}>Import completed successfully</h2></div>
        <p style={styles.muted}>The database transaction was committed. Inserted and skipped counts are shown below.</p>
        <div style={styles.grid}>
          <div style={styles.stat}><div style={styles.statValue}>{importReport.summary.inserted_rows}</div><div style={styles.statLabel}>Rows inserted</div></div>
          <div style={styles.stat}><div style={styles.statValue}>{importReport.summary.skipped_rows}</div><div style={styles.statLabel}>Rows skipped as duplicates</div></div>
          <div style={styles.stat}><div style={{ ...styles.statValue, fontSize: 17 }}>Committed</div><div style={styles.statLabel}>Transaction status</div></div>
        </div>
        <div style={{ ...styles.tableWrap, marginTop: 15 }}>
          <table style={{ ...styles.table, minWidth: 460 }}>
            <thead><tr><th style={styles.th}>Category</th><th style={styles.th}>Inserted</th><th style={styles.th}>Skipped</th></tr></thead>
            <tbody>{Object.entries(importReport.category_results || {}).map(([category, result]) => <tr key={category}><td style={styles.td}>{CATEGORY_FIELDS[category]?.label || category}</td><td style={styles.td}>{result.inserted}</td><td style={styles.td}>{result.skipped}</td></tr>)}</tbody>
          </table>
        </div>
        {importReport.skipped_details?.length > 0 && <details style={{ marginTop: 13 }}>
          <summary style={{ cursor: "pointer", color: "#5144c7", fontSize: 12, fontWeight: 750 }}>View skipped row details ({importReport.skipped_details.length})</summary>
          <ul style={{ color: "#667085", fontSize: 12, lineHeight: 1.7 }}>{importReport.skipped_details.slice(0, 30).map((item, i) => <li key={i}>{CATEGORY_FIELDS[item.category]?.label || item.category}, Excel row {item.excel_row_number}: {item.reason}</li>)}</ul>
        </details>}
        <div style={styles.actions}><button style={{ ...styles.button, ...styles.secondary }} onClick={() => resetWorkflow(null)}><RefreshCw size={15} /> Import another workbook</button></div>
      </section>}
    </div>
  );
}
