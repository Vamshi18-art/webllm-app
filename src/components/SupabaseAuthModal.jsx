// ─── SupabaseAuthModal.jsx ────────────────────────────────────────────────────
// Login / Signup modal for Supabase cloud sync
// ─────────────────────────────────────────────────────────────────────────────
 
import { useState } from "react";
import {
  signInWithEmail,
  signUpWithEmail,
  signOut,
  isSupabaseConfigured,
  getUserRole,
} from "../lib/supabaseSync";
 
const ROLES = ["student", "teacher", "principal"];
 
function Field({ label, type = "text", value, onChange, placeholder }) {
  return (
    <label style={{ display: "block", marginBottom: 12 }}>
      <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 6, fontWeight: 600, textTransform: "uppercase", letterSpacing: ".05em" }}>
        {label}
      </div>
      <input
        type={type}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        style={{
          width: "100%",
          background: "var(--bg-input)",
          border: "1px solid var(--border-input)",
          borderRadius: 12,
          color: "var(--text-primary)",
          padding: "10px 14px",
          outline: "none",
          fontSize: 13,
          fontFamily: "var(--font-main)",
        }}
      />
    </label>
  );
}
 
export default function SupabaseAuthModal({ open, onClose, onAuth, currentUser }) {
  const [mode, setMode] = useState("login"); // login | signup
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("student");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
 
  if (!open) return null;
 
  if (!isSupabaseConfigured()) {
    return (
      <Overlay onClose={onClose}>
        <ModalBox onClose={onClose} title="Cloud Sync — Setup Required">
          <div style={{ padding: "20px 0", color: "var(--text-secondary)", fontSize: 13, lineHeight: 1.8 }}>
            <p>Supabase is not configured. Add these to your <code style={codeStyle}>.env</code> file:</p>
            <pre style={preStyle}>
{`VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your_anon_key`}
            </pre>
            <p>Then restart the dev server. See <strong>SETUP.md</strong> for full instructions.</p>
          </div>
        </ModalBox>
      </Overlay>
    );
  }
 
  // Already logged in — show account info
  if (currentUser) {
    return (
      <Overlay onClose={onClose}>
        <ModalBox onClose={onClose} title="Cloud Sync — Account">
          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 8 }}>Signed in as</div>
            <div style={{ fontSize: 15, fontWeight: 600, color: "var(--text-primary)" }}>{currentUser.email}</div>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 8, padding: "3px 10px", borderRadius: 20, background: "var(--rag-bg)", border: "1px solid rgba(167,139,250,.3)", fontSize: 11, color: "var(--rag-color)", fontWeight: 600, textTransform: "uppercase" }}>
              {getUserRole()}
            </div>
          </div>
          <div style={{ padding: "12px 14px", borderRadius: 12, background: "rgba(34,197,94,.06)", border: "1px solid rgba(34,197,94,.2)", fontSize: 12, color: "var(--success)", marginBottom: 20 }}>
            ✅ Auto-sync active — data syncs every 5 min and on tab close.
          </div>
          <button
            onClick={async () => { setBusy(true); await signOut(); setBusy(false); onAuth(null); onClose(); }}
            disabled={busy}
            style={dangerBtnStyle}
          >
            {busy ? "Signing out…" : "Sign Out"}
          </button>
        </ModalBox>
      </Overlay>
    );
  }
 
  const handleSubmit = async () => {
    setError(""); setSuccess("");
    if (!email || !password) { setError("Email and password required."); return; }
 
    setBusy(true);
    try {
      if (mode === "login") {
        const user = await signInWithEmail(email, password);
        setSuccess("Signed in! Syncing your data…");
        setTimeout(() => { onAuth(user); onClose(); }, 1000);
      } else {
        await signUpWithEmail(email, password, role);
        setSuccess("Account created! Check your email to confirm, then sign in.");
        setMode("login");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
 
  return (
    <Overlay onClose={onClose}>
      <ModalBox onClose={onClose} title={mode === "login" ? "Sign In — Cloud Sync" : "Create Account"}>
        {error && <Banner type="error">{error}</Banner>}
        {success && <Banner type="success">{success}</Banner>}
 
        <Field label="Email" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" />
        <Field label="Password" type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" />
 
        {mode === "signup" && (
          <label style={{ display: "block", marginBottom: 16 }}>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 6, fontWeight: 600, textTransform: "uppercase", letterSpacing: ".05em" }}>Role</div>
            <div style={{ display: "flex", gap: 8 }}>
              {ROLES.map(r => (
                <button
                  key={r}
                  onClick={() => setRole(r)}
                  style={{
                    flex: 1,
                    padding: "8px 0",
                    borderRadius: 10,
                    border: `1px solid ${role === r ? "var(--accent)" : "var(--border)"}`,
                    background: role === r ? "rgba(59,130,246,.12)" : "transparent",
                    color: role === r ? "var(--accent)" : "var(--text-secondary)",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                    textTransform: "capitalize",
                    fontFamily: "var(--font-main)",
                    transition: "all .15s",
                  }}
                >
                  {r}
                </button>
              ))}
            </div>
          </label>
        )}
 
        <button onClick={handleSubmit} disabled={busy} style={primaryBtnStyle}>
          {busy ? "Please wait…" : mode === "login" ? "Sign In & Sync" : "Create Account"}
        </button>
 
        <div style={{ textAlign: "center", marginTop: 14, fontSize: 12, color: "var(--text-muted)" }}>
          {mode === "login" ? (
            <>No account? <span onClick={() => { setMode("signup"); setError(""); }} style={linkStyle}>Create one</span></>
          ) : (
            <>Already have one? <span onClick={() => { setMode("login"); setError(""); }} style={linkStyle}>Sign in</span></>
          )}
        </div>
      </ModalBox>
    </Overlay>
  );
}
 
// ─── Helpers ──────────────────────────────────────────────────────────────────
 
function Overlay({ children, onClose }) {
  return (
    <div
      onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 2001, background: "rgba(0,0,0,.6)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
    >
      <div onClick={e => e.stopPropagation()}>{children}</div>
    </div>
  );
}
 
function ModalBox({ children, onClose, title }) {
  return (
    <div style={{ width: "min(440px, 100%)", background: "var(--bg-sidebar)", border: "1px solid var(--border)", borderRadius: 22, padding: 24, boxShadow: "0 20px 60px rgba(0,0,0,.5)" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
        <div style={{ fontSize: 16, fontWeight: 700, color: "var(--text-primary)" }}>{title}</div>
        <button onClick={onClose} style={{ background: "transparent", border: "none", color: "var(--text-muted)", cursor: "pointer", fontSize: 18, lineHeight: 1 }}>✕</button>
      </div>
      {children}
    </div>
  );
}
 
function Banner({ children, type }) {
  const isError = type === "error";
  return (
    <div style={{
      marginBottom: 14,
      padding: "10px 12px",
      borderRadius: 10,
      border: `1px solid ${isError ? "rgba(239,68,68,.3)" : "rgba(34,197,94,.3)"}`,
      background: isError ? "rgba(239,68,68,.08)" : "rgba(34,197,94,.08)",
      color: isError ? "#fca5a5" : "var(--success)",
      fontSize: 12.5,
    }}>
      {children}
    </div>
  );
}
 
const primaryBtnStyle = {
  width: "100%",
  background: "var(--accent)",
  color: "#fff",
  border: "none",
  borderRadius: 12,
  padding: "12px",
  cursor: "pointer",
  fontWeight: 700,
  fontSize: 13,
  fontFamily: "var(--font-main)",
  marginTop: 4,
};
 
const dangerBtnStyle = {
  ...primaryBtnStyle,
  background: "rgba(239,68,68,.12)",
  color: "var(--stop-color)",
  border: "1px solid rgba(239,68,68,.25)",
};
 
const codeStyle = {
  fontFamily: "var(--font-mono)",
  fontSize: 12,
  background: "var(--bg-input)",
  padding: "2px 6px",
  borderRadius: 4,
};
 
const preStyle = {
  marginTop: 10,
  padding: 12,
  background: "var(--bg-code)",
  borderRadius: 10,
  fontSize: 12,
  fontFamily: "var(--font-mono)",
  color: "var(--text-secondary)",
  lineHeight: 1.7,
  overflowX: "auto",
};
 
const linkStyle = {
  color: "var(--accent)",
  cursor: "pointer",
  fontWeight: 600,
};