import { useEffect, useState } from "react";
import { api, apiUrl, adminAuth } from "../api";
import { Alert, Badge, Empty, Loading, Modal, fmtDate } from "../ui";

const emptyForm = {
  name: "", fatherName: "", email: "", dob: "", cnic: "", academy: "",
  course: "", template: "", provider: "", certNo: "", issueDate: "",
};

/**
 * Certificates — admin ka control room.
 *   Create: naya student (koi record zaroori nahi) ya pehle se registered.
 *           Course dropdown me SAARE certificates/courses aate hain.
 *   Requests / Issued: student requests approve-reject, issued PDF + preview.
 */
export default function Certificates() {
  const [tab, setTab] = useState("create");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, pages: 1, page: 1 });
  const [counts, setCounts] = useState({ pending: 0, issued: 0, rejected: 0 });
  const [defaultProvider, setDefaultProvider] = useState("");

  const [groups, setGroups] = useState([]);
  const [templates, setTemplates] = useState({});

  /* create */
  const [mode, setMode] = useState("new");            // new | existing
  const [form, setForm] = useState(emptyForm);
  const [students, setStudents] = useState([]);
  const [studentQ, setStudentQ] = useState("");
  const [pick, setPick] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  /* approve / preview */
  const [target, setTarget] = useState(null);
  const [approveForm, setApproveForm] = useState(emptyForm);
  const [viewer, setViewer] = useState(null);

  useEffect(() => {
    api.config().then((r) => setDefaultProvider(r.provider || "")).catch(() => {});
    api.courses()
      .then((r) => { setGroups(r.groups || []); setTemplates(r.templates || {}); })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (mode !== "existing") return;
    api.registrations(undefined, "student", { page: 1, limit: 200, q: studentQ.trim() || undefined })
      .then((r) => setStudents(r.registrations || []))
      .catch(() => {});
  }, [mode, studentQ]);

  const load = (nextPage = page) => {
    setLoading(true);
    const status = tab === "requests" ? "pending" : tab === "issued" ? "issued" : undefined;
    api.certificates(status, undefined, { page: nextPage, limit: 20, q: search.trim() || undefined })
      .then((r) => {
        setRows(r.certificates || []);
        setMeta({ total: r.total || 0, pages: r.pages || 1, page: r.page || 1 });
        if (r.counts) setCounts(r.counts);
        setError("");
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => { if (tab !== "create") load(page); /* eslint-disable-next-line */ }, [tab, page]);

  const totalCourses = groups.reduce((n, g) => n + g.courses.length, 0);

  const switchMode = (next) => {
    setMode(next); setPick(null); setDone(null); setError(""); setMsg("");
    setForm({ ...emptyForm, provider: defaultProvider, issueDate: new Date().toISOString().slice(0, 10) });
  };

  const pickStudent = (s) => {
    setPick(s);
    setForm((f) => ({ ...f, name: s.name || "", email: s.email || "", dob: s.dob || "", course: s.course || "", academy: s.academy || "" }));
    setDone(null); setError(""); setMsg("");
  };

  const create = async () => {
    if (!form.name.trim()) return setError("Student ka naam likho.");
    if (!form.course) return setError("Course select karo (dropdown me saare certificates hain).");
    if (mode === "existing" && !pick) return setError("Pehle student select karo, ya 'New student' chuno.");
    setBusy(true); setError(""); setMsg(""); setDone(null);
    try {
      const body = {
        registrationId: mode === "existing" && pick ? pick.id : undefined,
        name: form.name.trim(),
        course: form.course,
        template: form.template || undefined,
        provider: form.provider || undefined,
        certNo: form.certNo || undefined,
        issueDate: form.issueDate || undefined,
        allowDuplicate: true,
        student: mode === "new" ? {
          name: form.name.trim(), fatherName: form.fatherName, email: form.email,
          dob: form.dob, cnic: form.cnic, academy: form.academy,
        } : undefined,
      };
      const r = await api.createCertificate(body);
      setDone(r.certificate);
      setMsg(`Certificate ${r.certificate.certNo} ban gaya${r.studentCreated ? " — naya student record bhi save ho gaya" : ""}. ` +
        (r.mail && r.mail.delivered ? "Email student ko chala gaya." : "SMTP off hai, email outbox me hai."));
      if (tab !== "create") load(1);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const openApprove = (c) => {
    setTarget(c);
    setApproveForm({ ...emptyForm, name: c.name, course: c.course, template: c.template || "",
      provider: defaultProvider, issueDate: new Date().toISOString().slice(0, 10) });
  };

  const approve = async () => {
    setBusy(true); setError(""); setMsg("");
    try {
      const r = await api.approveCertificate(target.id, approveForm);
      setMsg(`Certificate ${r.certificate.certNo} issue ho gaya.`);
      setTarget(null); load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const reject = async (c) => {
    const reason = window.prompt("Reject karne ki wajah (student ko dikhegi):", "");
    if (reason === null) return;
    try { await api.rejectCertificate(c.id, reason); setMsg(`Rejected: ${c.name}`); load(); }
    catch (e) { setError(e.message); }
  };

  const previewPng = async (c) => {
    try {
      const res = await fetch(apiUrl(`/api/certificates/${c.id}/preview`), {
        headers: { Authorization: `Bearer ${adminAuth.token()}` },
      });
      if (!res.ok) throw new Error("Preview available nahi hai.");
      setViewer({ url: URL.createObjectURL(await res.blob()), certNo: c.certNo });
    } catch (e) { setError(e.message); }
  };

  const downloadPdf = async (c) => {
    const tries = [
      { u: apiUrl(`/api/certificates/${c.id}/download`), h: { Authorization: `Bearer ${adminAuth.token()}` } },
      { u: apiUrl(`/api/pdf/${encodeURIComponent(c.certNo || "")}`), h: {} },
    ];
    let m = "PDF available nahi hai.";
    for (const t of tries) {
      try {
        const res = await fetch(t.u, { headers: t.h });
        if (!res.ok) { try { m = (await res.json()).error || m; } catch { /* ignore */ } continue; }
        const blob = await res.blob();
        if (!blob.size) continue;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = `OSHEQ-${c.certNo || c.id}.pdf`; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        return;
      } catch (err) { m = err.message || m; }
    }
    setError(m);
  };

  const tabBtn = (id, label, extra) => (
    <button type="button" role="tab" aria-selected={tab === id}
      className={tab === id ? "acct-tab active" : "acct-tab"} onClick={() => { setTab(id); setPage(1); }}>
      {label}{extra ? ` (${extra})` : ""}
    </button>
  );

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <>
      <div className="page-head">
        <div>
          <h3>Certificates</h3>
          <p>Naye student ka certificate banao — record na ho to bhi. QR scan par verify page khulta hai.</p>
        </div>
        <div className="page-head-actions">
          {tab !== "create" && <button className="btn btn-outline" onClick={() => load(page)}>Refresh</button>}
        </div>
      </div>

      <Alert kind="error">{error}</Alert>
      <Alert kind="ok">{msg}</Alert>

      <div className="card">
        <div className="acct-tabs" role="tablist">
          {tabBtn("create", "Create certificate")}
          {tabBtn("requests", "Requests", counts.pending)}
          {tabBtn("issued", "Issued", counts.issued)}
        </div>

        {tab === "create" && (
          <form onSubmit={(e) => { e.preventDefault(); create(); }} style={{ display: "grid", gap: 18 }}>
            <div className="mode-switch" role="group" aria-label="Student type">
              <button type="button" className={mode === "new" ? "mode-btn active" : "mode-btn"} onClick={() => switchMode("new")}>
                New student (koi record nahi)
              </button>
              <button type="button" className={mode === "existing" ? "mode-btn active" : "mode-btn"} onClick={() => switchMode("existing")}>
                Pehle se registered
              </button>
            </div>

            {mode === "existing" && (
              <>
                <div className="field">
                  <label>Student dhundo</label>
                  <input value={studentQ} onChange={(e) => setStudentQ(e.target.value)} placeholder="Naam ya email…" />
                </div>
                <div className="table-wrap" style={{ maxHeight: 240, overflow: "auto" }}>
                  <table className="data-table">
                    <thead><tr><th>Name</th><th>Email</th><th>Course</th><th>Status</th><th /></tr></thead>
                    <tbody>
                      {students.length === 0 ? (
                        <tr><td colSpan={5} className="cell-muted">Koi record nahi mila — "New student" wala option use karo.</td></tr>
                      ) : students.map((s) => (
                        <tr key={s.id}>
                          <td><strong>{s.name}</strong></td>
                          <td>{s.email}</td>
                          <td>{s.course}</td>
                          <td><Badge status={s.status} /></td>
                          <td>
                            <button type="button" className={pick && pick.id === s.id ? "btn btn-primary btn-sm" : "btn btn-outline btn-sm"}
                              onClick={() => pickStudent(s)}>
                              {pick && pick.id === s.id ? "Selected" : "Select"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {mode === "new" && (
              <div className="form-grid">
                <div className="field">
                  <label>Full name <span className="req">*</span></label>
                  <input required value={form.name} onChange={set("name")} placeholder="Jaisa certificate par chhape" />
                </div>
                <div className="field">
                  <label>Father name</label>
                  <input value={form.fatherName} onChange={set("fatherName")} />
                </div>
                <div className="field">
                  <label>Email</label>
                  <input type="email" value={form.email} onChange={set("email")} placeholder="student@example.com" />
                </div>
                <div className="field">
                  <label>Date of birth</label>
                  <input type="date" value={form.dob} onChange={set("dob")} />
                </div>
                <div className="field">
                  <label>CNIC / ID</label>
                  <input value={form.cnic} onChange={set("cnic")} placeholder="35202-1234567-1" />
                </div>
                <div className="field">
                  <label>Academy / ATP (optional)</label>
                  <input value={form.academy} onChange={set("academy")} />
                </div>
              </div>
            )}

            <div className="form-grid">
              <div className="field">
                <label>Certificate / course <span className="req">*</span>
                  <span className="cell-muted"> · {totalCourses} courses</span>
                </label>
                <select required value={form.course} onChange={set("course")}>
                  <option value="">Course select karo…</option>
                  {groups.map((g) => (
                    <optgroup key={g.group} label={`${g.group} (${g.courses.length})`}>
                      {g.courses.map((c) => <option key={c} value={c}>{c}</option>)}
                    </optgroup>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Design</label>
                <select value={form.template} onChange={set("template")}>
                  <option value="">Course se automatic</option>
                  <option value="osheq">{templates.osheq || "First Aid design"}</option>
                  <option value="oshas">{templates.oshas || "Standard design"}</option>
                </select>
              </div>
              <div className="field">
                <label>Issued by (provider line)</label>
                <input value={form.provider} onChange={set("provider")} placeholder={defaultProvider} />
              </div>
              <div className="field">
                <label>Certificate number (khaali = auto)</label>
                <input value={form.certNo} onChange={set("certNo")} placeholder="auto" />
              </div>
              <div className="field">
                <label>Issue date</label>
                <input type="date" value={form.issueDate} onChange={set("issueDate")} />
              </div>
              <div className="field" style={{ justifyContent: "flex-end" }}>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? "PDF ban raha hai…" : "Create certificate"}
                </button>
              </div>
            </div>

            {done && (
              <div className="alert ok" style={{ display: "grid", gap: 10 }}>
                <div><strong>{done.name}</strong> · {done.course}</div>
                <div>
                  Certificate no: <strong>{done.certNo}</strong> · QR: <code>{done.verifyUrl}</code>
                </div>
                <div style={{ display: "flex", gap: 14, alignItems: "flex-start", flexWrap: "wrap" }}>
                  <img src={apiUrl(`/api/qr/${done.certNo}`)} alt="QR" width={104} height={104}
                    style={{ border: "1px solid var(--line)", borderRadius: 8, background: "#fff" }} />
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => previewPng(done)}>Preview</button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => downloadPdf(done)}>PDF</button>
                  </div>
                </div>
              </div>
            )}

            <div>
              <h4 style={{ margin: "4px 0 8px" }}>All certificate courses</h4>
              <div style={{ display: "grid", gap: 10 }}>
                {groups.map((g) => (
                  <div key={g.group}>
                    <div className="cell-muted" style={{ fontWeight: 600 }}>{g.group} · {g.courses.length} courses</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
                      {g.courses.map((c) => (
                        <button type="button" key={c} className="academy-chip" onClick={() => setForm({ ...form, course: c })}>
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </form>
        )}

        {tab !== "create" && (
          <>
            <div className="filter-row">
              <div className="field" style={{ flex: "1 1 240px" }}>
                <label>Search</label>
                <input value={search} onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { setPage(1); load(1); } }}
                  placeholder="Student, course ya certificate no…" />
              </div>
              <div className="field grow-0">
                <button className="btn btn-outline" onClick={() => { setPage(1); load(1); }}>Go</button>
              </div>
            </div>

            {loading ? <Loading /> : rows.length === 0 ? (
              <Empty title="Is view me kuch nahi" note="Requests student portal se aati hain." />
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr><th>Student</th><th>Course</th><th>Design</th><th>Certificate no</th><th>Issued</th><th>Status</th><th>Actions</th></tr>
                  </thead>
                  <tbody>
                    {rows.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <strong>{c.name}</strong>
                          <div className="cell-muted">{c.email}</div>
                          {c.academyName ? <span className="academy-chip">{c.academyName}</span> : null}
                        </td>
                        <td>{c.course}</td>
                        <td className="cell-muted">{c.template === "osheq" ? "First Aid" : "Standard"}</td>
                        <td>{c.certNo || <span className="cell-muted">auto</span>}</td>
                        <td>{c.issuedAt ? fmtDate(c.issuedAt) : "—"}</td>
                        <td><Badge status={c.status} /></td>
                        <td>
                          <div className="row-actions">
                            {c.status === "pending" && (
                              <>
                                <button className="btn btn-ok btn-sm" onClick={() => openApprove(c)}>Approve</button>
                                <button className="btn btn-bad btn-sm" onClick={() => reject(c)}>Reject</button>
                              </>
                            )}
                            {c.status === "issued" && (
                              <>
                                <button className="btn btn-outline btn-sm" onClick={() => previewPng(c)}>Preview</button>
                                <button className="btn btn-primary btn-sm" onClick={() => downloadPdf(c)}>PDF</button>
                              </>
                            )}
                            {c.status === "rejected" && <span className="cell-muted">{c.rejectReason || "Rejected"}</span>}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {meta.pages > 1 && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 14, gap: 12 }}>
                <span style={{ fontSize: ".82rem", color: "var(--text-2)" }}>Page {meta.page} of {meta.pages} · {meta.total} total</span>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="btn btn-outline" disabled={meta.page <= 1} onClick={() => setPage(meta.page - 1)}>Previous</button>
                  <button className="btn btn-outline" disabled={meta.page >= meta.pages} onClick={() => setPage(meta.page + 1)}>Next</button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {target && (
        <Modal title="Approve certificate" subtitle={`${target.name} · ${target.email}`}
          onClose={() => setTarget(null)}
          footer={<>
            <button className="btn btn-outline" onClick={() => setTarget(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={approve} disabled={busy}>{busy ? "Generating…" : "Approve & generate PDF"}</button>
          </>}>
          <div className="alert info">Name aur course waise hi chhapte hain jaise yahan likha hai. Certificate number khaali = auto.</div>
          <div className="form-grid">
            <div className="field full"><label>Name on certificate</label>
              <input value={approveForm.name} onChange={(e) => setApproveForm({ ...approveForm, name: e.target.value })} /></div>
            <div className="field full"><label>Course</label>
              <input value={approveForm.course} onChange={(e) => setApproveForm({ ...approveForm, course: e.target.value })} /></div>
            <div className="field full"><label>Issued by (provider line)</label>
              <input value={approveForm.provider} onChange={(e) => setApproveForm({ ...approveForm, provider: e.target.value })} /></div>
            <div className="field full"><label>Design</label>
              <select value={approveForm.template} onChange={(e) => setApproveForm({ ...approveForm, template: e.target.value })}>
                <option value="">Course se automatic</option>
                <option value="osheq">{templates.osheq || "First Aid design"}</option>
                <option value="oshas">{templates.oshas || "Standard design"}</option>
              </select></div>
            <div className="field"><label>Certificate number (optional)</label>
              <input value={approveForm.certNo} onChange={(e) => setApproveForm({ ...approveForm, certNo: e.target.value })} placeholder="auto" /></div>
            <div className="field"><label>Issue date</label>
              <input type="date" value={approveForm.issueDate} onChange={(e) => setApproveForm({ ...approveForm, issueDate: e.target.value })} /></div>
          </div>
        </Modal>
      )}

      {viewer && (
        <Modal title={`Preview · ${viewer.certNo}`}
          onClose={() => { URL.revokeObjectURL(viewer.url); setViewer(null); }}
          footer={<button className="btn btn-outline" onClick={() => { URL.revokeObjectURL(viewer.url); setViewer(null); }}>Close</button>}>
          <img src={viewer.url} alt={`Certificate ${viewer.certNo}`} style={{ width: "100%", borderRadius: 10, border: "1px solid var(--line)" }} />
        </Modal>
      )}
    </>
  );
}
