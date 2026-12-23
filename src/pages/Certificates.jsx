import { useEffect, useMemo, useState } from "react";
import { api, apiUrl } from "../api";
import { Alert, Badge, Empty, Loading, Modal, fmtDate } from "../ui";

/* Admin token — same storage key the other admin pages use. */
const token = () => localStorage.getItem("osheq_admin_token") || "";
const authHeaders = () => (token() ? { Authorization: `Bearer ${token()}` } : {});

const blank = { name: "", email: "", dob: "", course: "", template: "", provider: "", certNo: "", issueDate: "" };

/**
 * Certificates — the admin creates the student record and the certificate.
 *   Create certificate : brand-new student (name, email, date of birth, course) — no existing record needed
 *   Requests           : student ki taraf se aayi requests approve / reject
 *   Issued             : issued certificates — QR, preview, PDF download
 */
export default function Certificates() {
  const [tab, setTab] = useState("create");
  const [rows, setRows] = useState([]);
  const [counts, setCounts] = useState({ pending: 0, issued: 0, rejected: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, pages: 1, page: 1 });

  const [groups, setGroups] = useState([]);
  const [templates, setTemplates] = useState({});
  const [defaultProvider, setDefaultProvider] = useState("");

  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  const [target, setTarget] = useState(null);
  const [approveForm, setApproveForm] = useState(blank);
  const [viewer, setViewer] = useState(null);

  useEffect(() => {
    api.config().then((r) => {
      setDefaultProvider(r.provider || "");
      setForm((f) => ({ ...f, provider: r.provider || "", issueDate: new Date().toISOString().slice(0, 10) }));
    }).catch(() => {});
    api.courses().then((r) => { setGroups(r.groups || []); setTemplates(r.templates || {}); }).catch((e) => setError(e.message));
  }, []);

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

  /* Live: the shell polls in the background, so new requests appear here
     without pressing Refresh. */
  useEffect(() => {
    const onData = () => { if (tab !== "create") load(page); };
    window.addEventListener("osheq:data", onData);
    return () => window.removeEventListener("osheq:data", onData);
  }, [tab, page]);

  const courseCount = useMemo(() => groups.reduce((n, g) => n + (g.courses || []).length, 0), [groups]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const create = async () => {
    if (!form.name.trim()) return setError("Please enter the student's full name.");
    if (!form.course) return setError("Please choose a course.");
    setBusy(true); setError(""); setMsg(""); setDone(null);
    try {
      const r = await api.createCertificate({
        name: form.name.trim(),
        email: form.email.trim(),
        dob: form.dob,
        course: form.course,
        template: form.template || undefined,
        provider: form.provider || undefined,
        certNo: form.certNo || undefined,
        issueDate: form.issueDate || undefined,
        allowDuplicate: true,
      });
      setDone(r.certificate);
      setMsg(`Certificate ${r.certificate.certNo} ban gaya — download button neeche hai.` +
        (r.mail && r.mail.delivered ? " Email student ko chala gaya." : ""));
      setForm((f) => ({ ...blank, provider: f.provider, issueDate: f.issueDate }));
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  /* Fetch the PDF as bytes (with the auth header), then save it as a file. */
  const downloadPdf = async (c) => {
    const tries = [
      { url: apiUrl(`/api/certificates/${c.id}/download`), headers: authHeaders() },
      { url: apiUrl(`/api/pdf/${encodeURIComponent(c.certNo || "")}`), headers: {} },
    ];
    let why = "The PDF could not be downloaded.";
    for (const t of tries) {
      try {
        const res = await fetch(t.url, { headers: t.headers });
        if (!res.ok) { try { why = (await res.json()).error || why; } catch { /* ignore */ } continue; }
        const blob = await res.blob();
        if (!blob.size) { why = "The file came back empty. Please try again."; continue; }
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `OSHEQ-${c.certNo || c.id}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        setError("");
        return true;
      } catch (err) { why = err.message || why; }
    }
    setError(why);
    return false;
  };

  const previewPng = async (c) => {
    try {
      const res = await fetch(apiUrl(`/api/certificates/${c.id}/preview`), { headers: authHeaders() });
      if (!res.ok) throw new Error("Preview is not available — please download the PDF.");
      setViewer({ url: URL.createObjectURL(await res.blob()), certNo: c.certNo });
    } catch (e) { setError(e.message); }
  };

  const openApprove = (c) => {
    setTarget(c);
    setApproveForm({ ...blank, name: c.name, course: c.course, template: c.template || "",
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
    const reason = window.prompt("Reason for rejection (the student will see this):", "");
    if (reason === null) return;
    try { await api.rejectCertificate(c.id, reason); setMsg(`Rejected: ${c.name}`); load(); }
    catch (e) { setError(e.message); }
  };

  const toggleBlock = async (c) => {
    const blocked = c.status !== "blocked";
    if (!window.confirm(`${blocked ? "Block" : "Unblock"} certificate ${c.certNo || ""} of ${c.name}?`)) return;
    setError(""); setMsg("");
    try { await api.blockCertificate(c.id, blocked); setMsg(`${blocked ? "Blocked" : "Unblocked"}: ${c.name}`); load(); }
    catch (e) { setError(e.message); }
  };

  const remove = async (c) => {
    if (!window.confirm(`Delete certificate ${c.certNo || ""} of ${c.name}? Its QR will stop verifying. This cannot be undone.`)) return;
    setError(""); setMsg("");
    try { await api.deleteCertificate(c.id); setMsg(`Deleted: ${c.name}`); load(); }
    catch (e) { setError(e.message); }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h3>Certificates</h3>
          <p>Admin student add karta hai aur certificate banata hai. QR scan par verification page khulta hai.</p>
        </div>
        {tab !== "create" && (
          <div className="page-head-actions">
            <button className="btn btn-outline" onClick={() => load(page)}>Refresh</button>
          </div>
        )}
      </div>

      <Alert kind="error">{error}</Alert>
      <Alert kind="ok">{msg}</Alert>

      <div className="cert-tabs" role="tablist">
        {[["create", "New certificate"], ["requests", `Requests${counts.pending ? ` (${counts.pending})` : ""}`],
          ["issued", `Issued${counts.issued ? ` (${counts.issued})` : ""}`]].map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id}
            className={tab === id ? "cert-tab active" : "cert-tab"}
            onClick={() => { setTab(id); setPage(1); }}>{label}</button>
        ))}
      </div>

      {tab === "create" && (
        <div className="cert-grid">
          <form className="card cert-card" onSubmit={(e) => { e.preventDefault(); create(); }}>
            <div className="cert-card-head">
              <h4>Student &amp; certificate</h4>
              <span className="cert-hint">{courseCount} courses available</span>
            </div>

            <div className="cert-fields">
              <label className="cert-field">
                <span>Full name <b>*</b></span>
                <input required value={form.name} onChange={set("name")} placeholder="Exactly as it should appear on the certificate" />
              </label>
              <label className="cert-field">
                <span>Email</span>
                <input type="email" value={form.email} onChange={set("email")} placeholder="student@example.com" />
              </label>
              <label className="cert-field">
                <span>Date of birth</span>
                <input type="date" value={form.dob} onChange={set("dob")} />
              </label>
              <label className="cert-field">
                <span>Course <b>*</b></span>
                <select required value={form.course} onChange={set("course")}>
                  <option value="">Course select karo…</option>
                  {groups.map((g) => (
                    <optgroup key={g.group} label={g.group}>
                      {(g.courses || []).map((c) => <option key={c} value={c}>{c}</option>)}
                    </optgroup>
                  ))}
                </select>
              </label>
              <label className="cert-field">
                <span>Design</span>
                <select value={form.template} onChange={set("template")}>
                  <option value="">Course se automatic</option>
                  <option value="osheq">{templates.osheq || "First Aid design"}</option>
                  <option value="oshas">{templates.oshas || "Standard design"}</option>
                </select>
              </label>
              <label className="cert-field">
                <span>Issued by</span>
                <input value={form.provider} onChange={set("provider")} placeholder={defaultProvider} />
              </label>
              <label className="cert-field">
                <span>Certificate number</span>
                <input value={form.certNo} onChange={set("certNo")} placeholder="leave blank to auto-generate" />
              </label>
              <label className="cert-field">
                <span>Issue date</span>
                <input type="date" value={form.issueDate} onChange={set("issueDate")} />
              </label>
            </div>

            <div className="cert-actions">
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? "Generating PDF…" : "Create certificate"}
              </button>
              <button type="button" className="btn btn-outline" onClick={() => { setForm(blank); setDone(null); setError(""); }}>
                Clear
              </button>
            </div>
          </form>

          <div className="card cert-card cert-result">
            {done ? (
              <>
                <div className="cert-card-head"><h4>Certificate ready</h4><Badge status="issued" /></div>
                <div className="cert-result-body">
                  <img src={apiUrl(`/api/qr/${done.certNo}`)} alt="QR" width={120} height={120} className="cert-qr" />
                  <div className="cert-result-meta">
                    <div className="cert-big">{done.name}</div>
                    <div className="cell-muted">{done.course}</div>
                    <div className="cert-kv"><span>No</span><strong>{done.certNo}</strong></div>
                    <div className="cert-kv"><span>Verify</span><code>{done.verifyUrl}</code></div>
                  </div>
                </div>
                <div className="cert-actions">
                  <button type="button" className="btn btn-primary" onClick={() => downloadPdf(done)}>Download PDF</button>
                  <button type="button" className="btn btn-outline" onClick={() => previewPng(done)}>Preview</button>
                </div>
              </>
            ) : (
              <div className="cert-placeholder">
                <div className="cert-placeholder-icon">PDF</div>
                <h4>Certificate yahan aayega</h4>
                <p>Form bharo — PDF, QR aur verify link turant yahin dikhenge.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {tab !== "create" && (
        <div className="card">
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
            <Empty title="Nothing in this view" note="Create a new certificate from the “New certificate” tab." />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th>Student</th><th>Course</th><th>No</th><th>Issued</th><th>Status</th><th>Actions</th></tr>
                </thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <strong>{c.name}</strong>
                        <div className="cell-muted">{c.email}</div>
                      </td>
                      <td>{c.course}</td>
                      <td>{c.certNo || <span className="cell-muted">auto</span>}</td>
                      <td>{c.issuedAt ? fmtDate(c.issuedAt) : "—"}</td>
                      <td><Badge status={c.status} /></td>
                      <td>
                        <div className="row-actions">
                          {c.status === "issued" && (
                            <>
                              <button className="btn btn-primary btn-sm" onClick={() => downloadPdf(c)}>Download</button>
                              <button className="btn btn-outline btn-sm" onClick={() => previewPng(c)}>Preview</button>
                            </>
                          )}
                          {c.status === "pending" && (
                            <>
                              <button className="btn btn-ok btn-sm" onClick={() => openApprove(c)}>Approve</button>
                              <button className="btn btn-bad btn-sm" onClick={() => reject(c)}>Reject</button>
                            </>
                          )}
                          {c.status === "rejected" && <span className="cell-muted">{c.rejectReason || "Rejected"}</span>}
                          {(c.status === "issued" || c.status === "blocked") && (
                            <button className="btn btn-outline btn-sm" onClick={() => toggleBlock(c)}>
                              {c.status === "blocked" ? "Unblock" : "Block"}
                            </button>
                          )}
                          <button className="btn btn-bad btn-sm" onClick={() => remove(c)}>Delete</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {meta.pages > 1 && (
            <div className="cert-pager">
              <span className="cell-muted">Page {meta.page} of {meta.pages} · {meta.total} total</span>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="btn btn-outline" disabled={meta.page <= 1} onClick={() => setPage(meta.page - 1)}>Previous</button>
                <button className="btn btn-outline" disabled={meta.page >= meta.pages} onClick={() => setPage(meta.page + 1)}>Next</button>
              </div>
            </div>
          )}
        </div>
      )}

      {target && (
        <Modal title="Approve certificate" subtitle={`${target.name} · ${target.email}`}
          onClose={() => setTarget(null)}
          footer={<>
            <button className="btn btn-outline" onClick={() => setTarget(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={approve} disabled={busy}>{busy ? "Generating…" : "Approve & generate PDF"}</button>
          </>}>
          <div className="alert info">Name aur course waise hi chhapte hain jaise yahan likha hai.</div>
          <div className="cert-fields">
            <label className="cert-field"><span>Name on certificate</span>
              <input value={approveForm.name} onChange={(e) => setApproveForm({ ...approveForm, name: e.target.value })} /></label>
            <label className="cert-field"><span>Course</span>
              <input value={approveForm.course} onChange={(e) => setApproveForm({ ...approveForm, course: e.target.value })} /></label>
            <label className="cert-field"><span>Issued by</span>
              <input value={approveForm.provider} onChange={(e) => setApproveForm({ ...approveForm, provider: e.target.value })} /></label>
            <label className="cert-field"><span>Design</span>
              <select value={approveForm.template} onChange={(e) => setApproveForm({ ...approveForm, template: e.target.value })}>
                <option value="">Course se automatic</option>
                <option value="osheq">{templates.osheq || "First Aid design"}</option>
                <option value="oshas">{templates.oshas || "Standard design"}</option>
              </select></label>
            <label className="cert-field"><span>Certificate number</span>
              <input value={approveForm.certNo} onChange={(e) => setApproveForm({ ...approveForm, certNo: e.target.value })} placeholder="auto" /></label>
            <label className="cert-field"><span>Issue date</span>
              <input type="date" value={approveForm.issueDate} onChange={(e) => setApproveForm({ ...approveForm, issueDate: e.target.value })} /></label>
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
