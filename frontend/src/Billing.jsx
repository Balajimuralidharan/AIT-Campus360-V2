import { useEffect, useMemo, useState } from "react";
import { FilePlus2, Download, Search, ReceiptText, IndianRupee, RefreshCw } from "lucide-react";

const API = "http://127.0.0.1:8001";

export default function BillingPage({ token, onUnauthorized }) {
  const [students, setStudents] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [selectedStudent, setSelectedStudent] = useState("");
  const [search, setSearch] = useState("");
  const [course, setCourse] = useState("");
  const [mobile, setMobile] = useState("");
  const [address, setAddress] = useState("");
  const [fee, setFee] = useState("");
  const [discount, setDiscount] = useState("0");
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0,10));
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [payments, setPayments] = useState([]);
  const [payAmount, setPayAmount] = useState("");
  const [payMode, setPayMode] = useState("Cash");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const authFetch = async (url, options = {}) => {
    const response = await fetch(url, {
      ...options,
      headers: { ...(options.headers || {}), Authorization: `Bearer ${token}` }
    });
    if (response.status === 401) onUnauthorized?.();
    return response;
  };

  const load = async () => {
    setBusy(true); setError("");
    try {
      const [s, i] = await Promise.all([
        authFetch(`${API}/api/students`),
        authFetch(`${API}/api/billing/invoices`)
      ]);
      if (!s.ok || !i.ok) throw new Error("Unable to load billing data.");
      setStudents(await s.json());
      setInvoices(await i.json());
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  useEffect(() => { load(); }, []);

  const filteredStudents = useMemo(() => {
    const term = search.trim().toLowerCase();
    return students.filter(s => !term || `${s.full_name} ${s.roll_number} ${s.email}`.toLowerCase().includes(term));
  }, [students, search]);

  const chooseStudent = id => {
    setSelectedStudent(id);
    const s = students.find(x => String(x.id) === String(id));
    setCourse(s?.course_title || "");
    setMobile("");
    setAddress("");
  };

  const chooseInvoice = async invoice => {
    setSelectedInvoice(invoice); setError("");
    try {
      const response = await authFetch(`${API}/api/billing/invoices/${invoice.id}/payments`);
      if (!response.ok) throw new Error("Unable to load payment history.");
      setPayments(await response.json());
    } catch (e) { setError(e.message); }
  };

  const createInvoice = async e => {
    e.preventDefault(); setError(""); setNotice("");
    if (!selectedStudent) return setError("Select a student first.");
    setBusy(true);
    try {
      const response = await authFetch(`${API}/api/billing/invoices`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_id: Number(selectedStudent), course_title: course,
          student_mobile: mobile, student_address: address,
          total_fee: fee, discount, invoice_date: invoiceDate
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || "Invoice creation failed.");
      setNotice(`Invoice ${data.invoice_number} created.`);
      setFee(""); setDiscount("0");
      await load(); await chooseInvoice(data);
      download(`${API}/api/billing/invoices/${data.id}/pdf`, `${data.invoice_number}.pdf`);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const recordPayment = async e => {
    e.preventDefault(); if (!selectedInvoice) return;
    setError(""); setNotice(""); setBusy(true);
    try {
      const response = await authFetch(`${API}/api/billing/invoices/${selectedInvoice.id}/payments`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: payAmount, payment_mode: payMode, transaction_reference: reference })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || "Payment could not be saved.");
      setNotice(`Payment saved. Receipt: ${data.receipt_number}`);
      setPayAmount(""); setReference("");
      await load();
      const updated = (await (await authFetch(`${API}/api/billing/invoices/${selectedInvoice.id}`)).json());
      await chooseInvoice(updated);
      download(`${API}/api/billing/payments/${data.id}/receipt.pdf`, `${data.receipt_number}.pdf`);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const download = async (url, filename) => {
    try {
      const response = await authFetch(url);
      if (!response.ok) throw new Error("PDF download failed.");
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = objectUrl; a.download = filename; a.click();
      URL.revokeObjectURL(objectUrl);
    } catch (e) { setError(e.message); }
  };

  const refreshSelected = async () => {
    if (!selectedInvoice) return;
    const r = await authFetch(`${API}/api/billing/invoices/${selectedInvoice.id}`);
    if (r.ok) await chooseInvoice(await r.json());
  };

  return <div className="billing-page">
    <div className="page-heading">
      <div><div className="eyebrow">ACCOUNTS · BILLING</div><h1>Invoices & Payments</h1>
        <p>Create professional fee invoices, record instalments and issue PDF receipts.</p></div>
      <button className="secondary-btn" onClick={load} disabled={busy}><RefreshCw size={16}/> Refresh</button>
    </div>
    {error && <div className="notice error">{error}</div>}
    {notice && <div className="notice success">{notice}</div>}
    <div className="stats-grid">
      <div className="stat-card"><div className="stat-icon blue"><FilePlus2 size={19}/></div><div className="stat-label">Invoices created</div><div className="stat-value">{invoices.length}</div></div>
      <div className="stat-card"><div className="stat-icon green"><IndianRupee size={19}/></div><div className="stat-label">Invoice value</div><div className="stat-value">₹{invoices.reduce((a,x)=>a+Number(x.total_amount||0),0).toLocaleString("en-IN")}</div></div>
      <div className="stat-card"><div className="stat-icon purple"><ReceiptText size={19}/></div><div className="stat-label">Outstanding</div><div className="stat-value">₹{invoices.reduce((a,x)=>a+Number(x.balance_due||0),0).toLocaleString("en-IN")}</div></div>
    </div>
    <div className="billing-grid">
      <section className="panel">
        <div className="panel-heading"><h2>Create fee invoice</h2><span>PDF invoice</span></div>
        <form onSubmit={createInvoice}>
          <label>Find student <div className="input-icon"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name, roll number or email"/></div></label>
          <label>Select student<select required value={selectedStudent} onChange={e=>chooseStudent(e.target.value)}><option value="">Choose a student</option>{filteredStudents.map(s=><option key={s.id} value={s.id}>{s.full_name} — {s.roll_number}</option>)}</select></label>
          <label>Course / fee description<input required minLength="2" value={course} onChange={e=>setCourse(e.target.value)} placeholder="e.g. Python Data Science"/></label>
          <div className="form-grid">
            <label>Student mobile<input value={mobile} onChange={e=>setMobile(e.target.value)} placeholder="Mobile number"/></label>
            <label>Invoice date<input type="date" value={invoiceDate} onChange={e=>setInvoiceDate(e.target.value)}/></label>
            <label>Student address<textarea rows="2" value={address} onChange={e=>setAddress(e.target.value)} placeholder="Address for invoice"/></label>
            <label>Total course fee (₹)<input required type="number" min="0.01" step="0.01" value={fee} onChange={e=>setFee(e.target.value)} placeholder="0.00"/></label>
            <label>Discount (₹)<input type="number" min="0" step="0.01" value={discount} onChange={e=>setDiscount(e.target.value)}/></label>
          </div>
          <div className="billing-total"><span>Net payable</span><strong>₹{Math.max(0,Number(fee||0)-Number(discount||0)).toLocaleString("en-IN",{minimumFractionDigits:2})}</strong></div>
          <button className="primary-btn" disabled={busy}><FilePlus2 size={17}/> {busy?"Processing...":"Create invoice & download PDF"}</button>
        </form>
      </section>
      <section className="panel">
        <div className="panel-heading"><h2>Invoice register</h2><span>{invoices.length} records</span></div>
        <div className="billing-list">{invoices.map(i=><button key={i.id} className={`billing-row ${selectedInvoice?.id===i.id?"selected":""}`} onClick={()=>chooseInvoice(i)}>
          <span><b>{i.student_name}</b><small>{i.invoice_number} · {i.course_title}</small></span>
          <span className="billing-amount"><b>₹{Number(i.total_amount).toLocaleString("en-IN")}</b><small>Due ₹{Number(i.balance_due).toLocaleString("en-IN")}</small></span>
        </button>)}{!invoices.length && <p className="empty-state">No invoices yet. Create the first invoice.</p>}</div>
      </section>
    </div>
    {selectedInvoice && <section className="panel billing-detail">
      <div className="panel-heading"><div><h2>{selectedInvoice.invoice_number}</h2><p>{selectedInvoice.student_name} · {selectedInvoice.student_roll_number}</p></div>
        <button className="secondary-btn" onClick={()=>download(`${API}/api/billing/invoices/${selectedInvoice.id}/pdf`,`${selectedInvoice.invoice_number}.pdf`)}><Download size={16}/> Invoice PDF</button></div>
      <div className="stats-grid compact">
        <div><small>Total payable</small><b>₹{Number(selectedInvoice.total_amount).toLocaleString("en-IN")}</b></div>
        <div><small>Paid</small><b>₹{Number(selectedInvoice.amount_paid).toLocaleString("en-IN")}</b></div>
        <div><small>Balance</small><b>₹{Number(selectedInvoice.balance_due).toLocaleString("en-IN")}</b></div>
      </div>
      {Number(selectedInvoice.balance_due)>0 && <form className="payment-form" onSubmit={recordPayment}>
        <h3>Record a payment</h3><div className="form-grid">
          <label>Amount received (₹)<input required type="number" min="0.01" max={selectedInvoice.balance_due} step="0.01" value={payAmount} onChange={e=>setPayAmount(e.target.value)}/></label>
          <label>Payment mode<select value={payMode} onChange={e=>setPayMode(e.target.value)}><option>Cash</option><option>UPI</option><option>Bank Transfer</option><option>Card</option><option>Cheque</option></select></label>
          <label>Transaction reference (optional)<input value={reference} onChange={e=>setReference(e.target.value)} placeholder="UPI / bank reference"/></label>
        </div><button className="primary-btn" disabled={busy}><ReceiptText size={17}/> Save payment & download receipt</button>
      </form>}
      <h3>Payment history</h3>
      <div className="table-wrap"><table><thead><tr><th>Receipt</th><th>Date</th><th>Amount</th><th>Mode</th><th>PDF</th></tr></thead><tbody>
        {payments.map(p=><tr key={p.id}><td>{p.receipt_number}</td><td>{p.payment_date}</td><td>₹{Number(p.amount).toLocaleString("en-IN")}</td><td>{p.payment_mode}</td><td><button className="icon-btn" onClick={()=>download(`${API}/api/billing/payments/${p.id}/receipt.pdf`,`${p.receipt_number}.pdf`)}><Download size={16}/></button></td></tr>)}
        {!payments.length && <tr><td colSpan="5">No payments recorded for this invoice.</td></tr>}
      </tbody></table></div>
    </section>}
  </div>;
}
