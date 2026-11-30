/** Small shared UI pieces — keeps every page visually consistent. */

export function Stat({ icon, label, value, tone = "brand", foot }) {
  return (
    <div className="stat">
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        <span className={`stat-icon ${tone}`}>{icon}</span>
      </div>
      <div className="stat-value">{typeof value === "number" ? value.toLocaleString() : value}</div>
      {foot && <div className="stat-foot">{foot}</div>}
    </div>
  );
}

const LABELS = {
  pending: "Pending",
  approved: "Approved",
  issued: "Issued",
  rejected: "Rejected",
  active: "Active",
  inactive: "Inactive",
};

export function Badge({ status }) {
  const s = String(status || "pending").toLowerCase();
  return <span className={`badge ${s}`}>{LABELS[s] || status}</span>;
}

export function Empty({ title = "Kuch not found", note }) {
  return (
    <div className="empty">
      <b>{title}</b>
      {note || "Change the filter and try again."}
    </div>
  );
}

export function Loading({ label = "Loading…" }) {
  return <div className="loading">{label}</div>;
}

export function Alert({ kind = "error", children }) {
  if (!children) return null;
  return <div className={`alert ${kind}`}>{children}</div>;
}

export function Modal({ title, subtitle, children, onClose, footer }) {
  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h4>{title}</h4>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

/** initials like "Qudrat Khan" -> "QK" */
export function initials(name = "") {
  return name.split(" ").filter(Boolean).map((x) => x[0]).join("").slice(0, 2).toUpperCase() || "OS";
}

export function fmtDate(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
}
