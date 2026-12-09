export default function Modal({ title, onClose, children, width = 480 }) {
  return (
    <div style={{
      position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)",
      display: "flex", alignItems: "center", justifyContent: "center", zIndex: 200
    }} onClick={onClose}>
      <div style={{
        background: "var(--bg-card)", borderRadius: 18, padding: "22px 20px",
        width: typeof width === "number" ? `min(94vw, ${width}px)` : width,
        maxWidth: "94vw",
        border: "1px solid var(--border-color)", boxShadow: "var(--shadow-modal)",
        maxHeight: "90dvh", overflowY: "auto",
        transition: "background-color 0.25s ease, border-color 0.25s ease, box-shadow 0.25s ease"
      }} onClick={e => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 22 }}>
          <div style={{ fontSize: 17, fontWeight: 700, color: "var(--text-primary)", transition: "color 0.25s ease" }}>{title}</div>
          <button onClick={onClose} style={{
            border: "none", background: "none", fontSize: 20, color: "var(--text-secondary)", cursor: "pointer", transition: "color 0.25s ease"
          }}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, children }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <label style={{
        fontSize: 11, fontWeight: 600, color: "var(--text-secondary)",
        textTransform: "uppercase", letterSpacing: "0.5px",
        display: "block", marginBottom: 6, transition: "color 0.25s ease"
      }}>{label}</label>
      {children}
    </div>
  );
}

export function Input({ ...props }) {
  return (
    <input {...props} style={{
      width: "100%", padding: "10px 14px", borderRadius: 10,
      border: "1px solid var(--border-color)", fontSize: 14, outline: "none",
      color: "var(--text-primary)", background: "var(--bg-input)",
      transition: "background-color 0.25s ease, border-color 0.25s ease, color 0.25s ease",
      ...props.style
    }} />
  );
}

export function Select({ children, ...props }) {
  return (
    <select {...props} style={{
      width: "100%", padding: "10px 14px", borderRadius: 10,
      border: "1px solid var(--border-color)", fontSize: 14, outline: "none",
      color: "var(--text-primary)", background: "var(--bg-input)",
      transition: "background-color 0.25s ease, border-color 0.25s ease, color 0.25s ease",
      ...props.style
    }}>
      {children}
    </select>
  );
}

export function ModalButtons({ onCancel, onSave, saveLabel = "Save", loading }) {
  return (
    <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
      <button onClick={onCancel} style={{
        flex: 1, padding: 11, borderRadius: 10, border: "1px solid var(--border-color)",
        background: "transparent", fontWeight: 600, fontSize: 14, color: "var(--text-secondary)",
        transition: "all 0.25s ease"
      }}>Cancel</button>
      <button onClick={onSave} disabled={loading} style={{
        flex: 2, padding: 11, borderRadius: 10, border: "none",
        background: loading ? "var(--accent-hover)" : "var(--accent-color)", color: "#fff",
        fontWeight: 700, fontSize: 14,
        transition: "all 0.25s ease"
      }}>{loading ? "Saving…" : saveLabel}</button>
    </div>
  );
}