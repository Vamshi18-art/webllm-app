// ─── CalendarModal.jsx ────────────────────────────────────────────────────────
// Feature 2: Google Calendar UI
// View events, create events, build study plans
// ─────────────────────────────────────────────────────────────────────────────
 
import { useState, useEffect } from "react";
import {
  initGoogleCalendar,
  requestCalendarAuth,
  getUpcomingEvents,
  createEventFromPrompt,
  createStudyPlan,
  isCalendarConfigured,
  isCalendarAuthed,
} from "../lib/calendarTool";
import { getEngine } from "../ai";
 
export default function CalendarModal({ open, onClose }) {
  const [tab, setTab] = useState("events"); // events | create | study
  const [authed, setAuthed] = useState(isCalendarAuthed());
  const [initing, setIniting] = useState(false);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [studySubject, setStudySubject] = useState("");
  const [examDate, setExamDate] = useState("");
  const [hoursPerDay, setHoursPerDay] = useState(2);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
 
  useEffect(() => {
    if (!open) return;
    setError(""); setStatus("");
    if (isCalendarConfigured() && !initing) {
      setIniting(true);
      initGoogleCalendar()
        .then(() => { setAuthed(isCalendarAuthed()); })
        .catch(err => setError(err.message))
        .finally(() => setIniting(false));
    }
  }, [open]);
 
  if (!open) return null;
 
  const handleAuth = async () => {
    setError(""); setLoading(true);
    try {
      await requestCalendarAuth();
      setAuthed(true);
      await loadEvents();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };
 
  const loadEvents = async () => {
    setLoading(true); setError("");
    try {
      const ev = await getUpcomingEvents(15, 14);
      setEvents(ev);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };
 
  const handleCreate = async () => {
    if (!prompt.trim()) return;
    setLoading(true); setError(""); setStatus("");
    try {
      const engine = getEngine();
      const ev = await createEventFromPrompt(engine, prompt);
      setStatus(`✅ Created: "${ev.summary}"`);
      setPrompt("");
      if (tab === "events") await loadEvents();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };
 
  const handleStudyPlan = async () => {
    if (!studySubject.trim() || !examDate) return;
    setLoading(true); setError(""); setStatus("");
    try {
      const engine = getEngine();
      const created = await createStudyPlan(engine, studySubject, new Date(examDate).toISOString(), hoursPerDay);
      setStatus(`✅ Created ${created.length} study sessions for "${studySubject}"`);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };
 
  return (
    <div style={overlayStyle} onClick={onClose}>
      <div style={boxStyle} onClick={e => e.stopPropagation()}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700, color: "var(--text-primary)" }}>📅 Google Calendar</div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3 }}>
              {authed ? "Connected — read events, create schedules" : "Sign in to access your calendar"}
            </div>
          </div>
          <button onClick={onClose} style={closeBtnStyle}>Close</button>
        </div>
 
        {!isCalendarConfigured() && (
          <div style={warnBox}>
            ⚠️ Google Calendar not configured. Add <code style={codeStyle}>VITE_GOOGLE_CLIENT_ID</code> and <code style={codeStyle}>VITE_GOOGLE_API_KEY</code> to your .env file. See SETUP.md.
          </div>
        )}
 
        {error && <div style={errorBox}>{error}</div>}
        {status && <div style={successBox}>{status}</div>}
 
        {!authed ? (
          <div style={{ textAlign: "center", padding: "32px 0" }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>🗓️</div>
            <div style={{ fontSize: 14, color: "var(--text-secondary)", marginBottom: 20 }}>
              Connect your Google Calendar to view events, create study plans, and set reminders.
            </div>
            <button onClick={handleAuth} disabled={loading || !isCalendarConfigured()} style={primaryBtn}>
              {loading ? "Connecting…" : "Sign in with Google"}
            </button>
          </div>
        ) : (
          <>
            <div style={{ display: "flex", gap: 4, marginBottom: 16, background: "var(--bg-input)", borderRadius: 12, padding: 4 }}>
              {[["events", "📋 Events"], ["create", "➕ Create"], ["study", "📚 Study Plan"]].map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => { setTab(key); if (key === "events" && !events.length) loadEvents(); }}
                  style={{ flex: 1, padding: "8px 0", borderRadius: 9, border: "none", background: tab === key ? "var(--bg-sidebar)" : "transparent", color: tab === key ? "var(--text-primary)" : "var(--text-muted)", fontSize: 12, fontWeight: tab === key ? 600 : 400, cursor: "pointer", fontFamily: "var(--font-main)", transition: "all .15s" }}
                >
                  {label}
                </button>
              ))}
            </div>
 
            {tab === "events" && (
              <div>
                <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
                  <button onClick={loadEvents} disabled={loading} style={ghostBtn}>
                    {loading ? "Loading…" : "🔄 Refresh"}
                  </button>
                </div>
                {events.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "24px 0", color: "var(--text-muted)", fontSize: 13 }}>
                    {loading ? "Fetching events…" : "No upcoming events in the next 14 days."}
                  </div>
                ) : (
                  <div style={{ maxHeight: 380, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
                    {events.map(ev => {
                      const start = ev.start?.dateTime || ev.start?.date;
                      const formatted = start ? new Date(start).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "All day";
                      return (
                        <div key={ev.id} style={{ padding: "10px 14px", background: "var(--bg-hover)", border: "1px solid var(--border)", borderRadius: 12 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)", marginBottom: 2 }}>{ev.summary || "Untitled"}</div>
                          <div style={{ fontSize: 11.5, color: "var(--accent)" }}>{formatted}</div>
                          {ev.description && <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 4, lineHeight: 1.5 }}>{ev.description.slice(0, 100)}</div>}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
 
            {tab === "create" && (
              <div>
                <div style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 12, lineHeight: 1.6 }}>
                  Describe the event in plain language — WebLLM will parse the details and create it.
                </div>
                <textarea
                  value={prompt}
                  onChange={e => setPrompt(e.target.value)}
                  placeholder={"e.g. Physics revision session tomorrow 4pm to 6pm with a 30 min reminder"}
                  rows={4}
                  style={textareaStyle}
                />
                <button onClick={handleCreate} disabled={loading || !prompt.trim()} style={primaryBtn}>
                  {loading ? "Creating…" : "✨ Create Event"}
                </button>
              </div>
            )}
 
            {tab === "study" && (
              <div>
                <div style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 14, lineHeight: 1.6 }}>
                  Generate a full study plan leading up to your exam — sessions will be added to your Google Calendar.
                </div>
                <label style={labelStyle}>
                  <span style={labelSpan}>Subject</span>
                  <input type="text" value={studySubject} onChange={e => setStudySubject(e.target.value)} placeholder="e.g. Chemistry, Mathematics" style={inputStyle} />
                </label>
                <label style={labelStyle}>
                  <span style={labelSpan}>Exam Date</span>
                  <input type="date" value={examDate} onChange={e => setExamDate(e.target.value)} style={inputStyle} />
                </label>
                <label style={labelStyle}>
                  <span style={labelSpan}>Hours per day</span>
                  <input type="number" min={1} max={8} value={hoursPerDay} onChange={e => setHoursPerDay(Number(e.target.value))} style={{ ...inputStyle, width: 80 }} />
                </label>
                <button onClick={handleStudyPlan} disabled={loading || !studySubject.trim() || !examDate} style={primaryBtn}>
                  {loading ? "Generating…" : "📚 Generate Study Plan"}
                </button>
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
const boxStyle = { width: "min(560px, 100%)", maxHeight: "90vh", overflow: "auto", borderRadius: 22, background: "var(--bg-sidebar)", border: "1px solid var(--border)", boxShadow: "0 20px 60px rgba(0,0,0,.45)", padding: 20 };
const closeBtnStyle = { background: "transparent", border: "1px solid var(--border)", color: "var(--text-secondary)", borderRadius: 10, padding: "7px 14px", cursor: "pointer", fontSize: 12, fontFamily: "var(--font-main)" };
const warnBox = { padding: "10px 14px", borderRadius: 12, border: "1px solid rgba(245,158,11,.3)", background: "rgba(245,158,11,.08)", color: "var(--warning)", fontSize: 12.5, marginBottom: 14, lineHeight: 1.6 };
const errorBox = { padding: "10px 14px", borderRadius: 12, border: "1px solid rgba(239,68,68,.3)", background: "rgba(239,68,68,.08)", color: "#fca5a5", fontSize: 12.5, marginBottom: 14 };
const successBox = { padding: "10px 14px", borderRadius: 12, border: "1px solid rgba(34,197,94,.3)", background: "rgba(34,197,94,.08)", color: "var(--success)", fontSize: 12.5, marginBottom: 14 };
const primaryBtn = { background: "var(--accent)", color: "#fff", border: "none", borderRadius: 12, padding: "10px 18px", cursor: "pointer", fontWeight: 600, fontSize: 13, fontFamily: "var(--font-main)", marginTop: 10 };
const ghostBtn = { background: "transparent", color: "var(--text-secondary)", border: "1px solid var(--border)", borderRadius: 10, padding: "6px 12px", cursor: "pointer", fontSize: 12, fontFamily: "var(--font-main)" };
const textareaStyle = { width: "100%", background: "var(--bg-input)", border: "1px solid var(--border-input)", borderRadius: 12, color: "var(--text-primary)", padding: "10px 14px", outline: "none", fontSize: 13, fontFamily: "var(--font-main)", resize: "vertical", lineHeight: 1.6 };
const labelStyle = { display: "block", marginBottom: 12 };
const labelSpan = { display: "block", fontSize: 11, color: "var(--text-muted)", marginBottom: 5, fontWeight: 600, textTransform: "uppercase", letterSpacing: ".05em" };
const inputStyle = { width: "100%", background: "var(--bg-input)", border: "1px solid var(--border-input)", borderRadius: 12, color: "var(--text-primary)", padding: "9px 14px", outline: "none", fontSize: 13, fontFamily: "var(--font-main)" };
const codeStyle = { fontFamily: "var(--font-mono)", fontSize: 11, background: "rgba(255,255,255,.08)", padding: "1px 5px", borderRadius: 4 };