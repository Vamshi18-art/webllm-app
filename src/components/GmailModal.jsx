// ─── GmailModal.jsx ───────────────────────────────────────────────────────────
// Feature 3: Gmail UI — replaces EmailComposerModal
// Send emails, read inbox, bulk emails for teachers/principals
// ─────────────────────────────────────────────────────────────────────────────
 
import { useState, useEffect } from "react";
import {
  initGmail,
  requestGmailAuth,
  sendGmailFromPrompt,
  getUnreadEmails,
  summarizeEmails,
  sendBulkGmail,
  isGmailConfigured,
  isGmailAuthed,
  markAsRead,
} from "../lib/gmailTool";
import { getEngine } from "../ai";
import { getUserRole } from "../lib/supabaseSync";
 
const ROLE_FEATURES = {
  student:   ["inbox", "send"],
  teacher:   ["inbox", "send", "bulk"],
  principal: ["inbox", "send", "bulk"],
};
 
export default function GmailModal({ open, onClose, onSent, initialPrompt = "" }) {
  const [tab, setTab] = useState("send");
  const [authed, setAuthed] = useState(isGmailAuthed());
  const [initing, setIniting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [prompt, setPrompt] = useState(initialPrompt);
  const [emails, setEmails] = useState([]);
  const [summary, setSummary] = useState("");
  const [bulkPrompt, setBulkPrompt] = useState("");
  const [bulkRecipients, setBulkRecipients] = useState(""); // CSV format: name,email\n...
  const [bulkResults, setBulkResults] = useState([]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
 
  const role = getUserRole();
  const allowedTabs = ROLE_FEATURES[role] || ROLE_FEATURES.student;
 
  useEffect(() => {
    if (!open) return;
    setError(""); setStatus("");
    setPrompt(initialPrompt || "");
    if (isGmailConfigured() && !initing) {
      setIniting(true);
      initGmail()
        .then(() => { setAuthed(isGmailAuthed()); })
        .catch(err => setError(err.message))
        .finally(() => setIniting(false));
    }
  }, [open, initialPrompt]);
 
  if (!open) return null;
 
  const handleAuth = async () => {
    setError(""); setLoading(true);
    try {
      await requestGmailAuth();
      setAuthed(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };
 
  const handleSend = async () => {
    if (!prompt.trim()) return;
    setLoading(true); setError(""); setStatus("");
    try {
      const engine = getEngine();
      if (!engine) throw new Error("WebLLM model not ready. Please wait.");
      const result = await sendGmailFromPrompt(engine, prompt);
      setStatus(`✅ Email sent successfully (ID: ${result.id})`);
      setPrompt("");
      onSent?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };
 
  const loadInbox = async () => {
    setLoading(true); setError(""); setSummary("");
    try {
      const msgs = await getUnreadEmails(10);
      setEmails(msgs);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };
 
  const handleSummarize = async () => {
    if (!emails.length) return;
    setLoading(true); setError("");
    try {
      const engine = getEngine();
      const s = await summarizeEmails(engine, emails);
      setSummary(s);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };
 
  const handleBulk = async () => {
    if (!bulkPrompt.trim() || !bulkRecipients.trim()) return;
    setLoading(true); setError(""); setBulkResults([]);
    try {
      const engine = getEngine();
      if (!engine) throw new Error("WebLLM model not ready.");
 
      const recipients = bulkRecipients.trim().split("\n").map(line => {
        const [name, email] = line.split(",").map(s => s.trim());
        return { name, email };
      }).filter(r => r.email?.includes("@"));
 
      if (!recipients.length) throw new Error("No valid recipients found. Use format: Name, email@example.com");
 
      const results = await sendBulkGmail(engine, { recipients, promptTemplate: bulkPrompt });
      setBulkResults(results);
      const sent = results.filter(r => r.ok).length;
      setStatus(`✅ Sent ${sent}/${results.length} emails.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };
 
  return (
    <div style={overlayStyle} onClick={onClose}>
      <div style={boxStyle} onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700, color: "var(--text-primary)" }}>✉️ Gmail</div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3 }}>
              {authed ? `Connected — ${role} view` : "Sign in to use Gmail features"}
            </div>
          </div>
          <button onClick={onClose} style={closeBtnStyle}>Close</button>
        </div>
 
        {!isGmailConfigured() && (
          <div style={warnBox}>
            ⚠️ Gmail not configured. Add <code style={codeStyle}>VITE_GOOGLE_CLIENT_ID</code> and <code style={codeStyle}>VITE_GOOGLE_API_KEY</code> to .env. See SETUP.md.
          </div>
        )}
 
        {error && <div style={errorBox}>{error}</div>}
        {status && <div style={successBox}>{status}</div>}
 
        {!authed ? (
          <div style={{ textAlign: "center", padding: "32px 0" }}>
            <div style={{ fontSize: 44, marginBottom: 12 }}>📧</div>
            <div style={{ fontSize: 14, color: "var(--text-secondary)", marginBottom: 20 }}>
              Connect your Gmail account to send emails using natural language, read your inbox, and more.
            </div>
            <button onClick={handleAuth} disabled={loading || !isGmailConfigured()} style={primaryBtn}>
              {loading ? "Connecting…" : "Sign in with Google"}
            </button>
          </div>
        ) : (
          <>
            {/* Tabs */}
            <div style={{ display: "flex", gap: 4, marginBottom: 16, background: "var(--bg-input)", borderRadius: 12, padding: 4 }}>
              {[
                allowedTabs.includes("send")  && ["send",  "✉️ Send"],
                allowedTabs.includes("inbox") && ["inbox", "📥 Inbox"],
                allowedTabs.includes("bulk")  && ["bulk",  "📨 Bulk"],
              ].filter(Boolean).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => { setTab(key); if (key === "inbox" && !emails.length) loadInbox(); }}
                  style={{ flex: 1, padding: "8px 0", borderRadius: 9, border: "none", background: tab === key ? "var(--bg-sidebar)" : "transparent", color: tab === key ? "var(--text-primary)" : "var(--text-muted)", fontSize: 12, fontWeight: tab === key ? 600 : 400, cursor: "pointer", fontFamily: "var(--font-main)", transition: "all .15s" }}
                >
                  {label}
                </button>
              ))}
            </div>
 
            {/* ── Send Tab ── */}
            {tab === "send" && (
              <div>
                <div style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 12, lineHeight: 1.6 }}>
                  Describe your email in plain language — WebLLM drafts it and Gmail sends it.
                </div>
                <textarea
                  value={prompt}
                  onChange={e => setPrompt(e.target.value)}
                  placeholder={"e.g. Send an email to john@school.edu asking for the assignment deadline extension. Be polite and professional."}
                  rows={5}
                  style={textareaStyle}
                />
                <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
                  <button onClick={handleSend} disabled={loading || !prompt.trim()} style={primaryBtn}>
                    {loading ? "Sending…" : "✉️ Draft & Send"}
                  </button>
                </div>
                <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 10, lineHeight: 1.6 }}>
                  💡 Include the recipient's email address in your description for best results.
                </div>
              </div>
            )}
 
            {/* ── Inbox Tab ── */}
            {tab === "inbox" && (
              <div>
                <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
                  <button onClick={loadInbox} disabled={loading} style={ghostBtn}>🔄 Refresh</button>
                  {emails.length > 0 && (
                    <button onClick={handleSummarize} disabled={loading} style={ghostBtn}>🤖 AI Summary</button>
                  )}
                </div>
 
                {summary && (
                  <div style={{ marginBottom: 14, padding: "12px 14px", background: "var(--bg-hover)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.7, whiteSpace: "pre-wrap" }}>
                    {summary}
                  </div>
                )}
 
                {emails.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "24px 0", color: "var(--text-muted)", fontSize: 13 }}>
                    {loading ? "Loading inbox…" : "No unread emails."}
                  </div>
                ) : (
                  <div style={{ maxHeight: 380, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
                    {emails.map(em => (
                      <div key={em.id} style={{ padding: "10px 14px", background: "var(--bg-hover)", border: "1px solid var(--border)", borderRadius: 12 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--text-primary)", marginBottom: 2 }}>{em.subject || "(No subject)"}</div>
                        <div style={{ fontSize: 11.5, color: "var(--accent)", marginBottom: 4 }}>{em.from}</div>
                        <div style={{ fontSize: 12, color: "var(--text-muted)", lineHeight: 1.5 }}>{em.snippet}</div>
                        <button
                          onClick={async () => { await markAsRead(em.id); setEmails(prev => prev.filter(e => e.id !== em.id)); }}
                          style={{ marginTop: 6, fontSize: 11, color: "var(--text-muted)", background: "transparent", border: "none", cursor: "pointer", padding: 0, fontFamily: "var(--font-main)" }}
                        >
                          Mark as read
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
 
            {/* ── Bulk Tab (Teacher / Principal only) ── */}
            {tab === "bulk" && (
              <div>
                <div style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 14, lineHeight: 1.7 }}>
                  Send personalized emails to multiple recipients. Use <code style={codeStyle}>{`{name}`}</code> in your prompt for personalization.
                </div>
 
                <label style={labelStyle}>
                  <span style={labelSpan}>Recipients (one per line: Name, email)</span>
                  <textarea
                    value={bulkRecipients}
                    onChange={e => setBulkRecipients(e.target.value)}
                    placeholder={"Arjun Sharma, arjun@school.edu\nPriya Patel, priya@school.edu\nRahul Gupta, rahul@school.edu"}
                    rows={4}
                    style={textareaStyle}
                  />
                </label>
 
                <label style={labelStyle}>
                  <span style={labelSpan}>Email Prompt Template</span>
                  <textarea
                    value={bulkPrompt}
                    onChange={e => setBulkPrompt(e.target.value)}
                    placeholder={`e.g. Write a reminder email to {name} that the parent-teacher meeting is on Friday at 3PM. Be warm and professional.`}
                    rows={4}
                    style={textareaStyle}
                  />
                </label>
 
                <button onClick={handleBulk} disabled={loading || !bulkPrompt.trim() || !bulkRecipients.trim()} style={primaryBtn}>
                  {loading ? "Sending…" : "📨 Send Bulk Emails"}
                </button>
 
                {bulkResults.length > 0 && (
                  <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 6 }}>
                    {bulkResults.map((r, i) => (
                      <div key={i} style={{ fontSize: 12, padding: "6px 10px", borderRadius: 8, background: r.ok ? "rgba(34,197,94,.08)" : "rgba(239,68,68,.08)", border: `1px solid ${r.ok ? "rgba(34,197,94,.2)" : "rgba(239,68,68,.2)"}`, color: r.ok ? "var(--success)" : "#fca5a5" }}>
                        {r.ok ? `✅ ${r.email}` : `❌ ${r.email} — ${r.error}`}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
 
// ─── Styles ───────────────────────────────────────────────────────────────────
 
const overlayStyle = { position: "fixed", inset: 0, zIndex: 2000, background: "rgba(0,0,0,.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 };
const boxStyle = { width: "min(600px, 100%)", maxHeight: "92vh", overflow: "auto", borderRadius: 22, background: "var(--bg-sidebar)", border: "1px solid var(--border)", boxShadow: "0 20px 60px rgba(0,0,0,.45)", padding: 20 };
const closeBtnStyle = { background: "transparent", border: "1px solid var(--border)", color: "var(--text-secondary)", borderRadius: 10, padding: "7px 14px", cursor: "pointer", fontSize: 12, fontFamily: "var(--font-main)" };
const warnBox = { padding: "10px 14px", borderRadius: 12, border: "1px solid rgba(245,158,11,.3)", background: "rgba(245,158,11,.08)", color: "var(--warning)", fontSize: 12.5, marginBottom: 14, lineHeight: 1.6 };
const errorBox = { padding: "10px 14px", borderRadius: 12, border: "1px solid rgba(239,68,68,.3)", background: "rgba(239,68,68,.08)", color: "#fca5a5", fontSize: 12.5, marginBottom: 14 };
const successBox = { padding: "10px 14px", borderRadius: 12, border: "1px solid rgba(34,197,94,.3)", background: "rgba(34,197,94,.08)", color: "var(--success)", fontSize: 12.5, marginBottom: 14 };
const primaryBtn = { background: "var(--accent)", color: "#fff", border: "none", borderRadius: 12, padding: "10px 18px", cursor: "pointer", fontWeight: 600, fontSize: 13, fontFamily: "var(--font-main)" };
const ghostBtn = { background: "transparent", color: "var(--text-secondary)", border: "1px solid var(--border)", borderRadius: 10, padding: "6px 12px", cursor: "pointer", fontSize: 12, fontFamily: "var(--font-main)" };
const textareaStyle = { width: "100%", background: "var(--bg-input)", border: "1px solid var(--border-input)", borderRadius: 12, color: "var(--text-primary)", padding: "10px 14px", outline: "none", fontSize: 13, fontFamily: "var(--font-main)", resize: "vertical", lineHeight: 1.6 };
const labelStyle = { display: "block", marginBottom: 12 };
const labelSpan = { display: "block", fontSize: 11, color: "var(--text-muted)", marginBottom: 5, fontWeight: 600, textTransform: "uppercase", letterSpacing: ".05em" };
const codeStyle = { fontFamily: "var(--font-mono)", fontSize: 11, background: "rgba(255,255,255,.08)", padding: "1px 5px", borderRadius: 4 };