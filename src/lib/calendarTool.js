
// ─── calendarTool.js ──────────────────────────────────────────────────────────
// Feature 2: Google Calendar Integration via MCP
// Read events, create study plans, set reminders
// Works for student, teacher, principal roles
// ─────────────────────────────────────────────────────────────────────────────
 
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || "";
const GOOGLE_API_KEY   = import.meta.env.VITE_GOOGLE_API_KEY || "";
const SCOPES = "https://www.googleapis.com/auth/calendar";
 
let _tokenClient = null;
let _accessToken = null;
let _gapiReady   = false;
 
// ─── Load GAPI & GIS ─────────────────────────────────────────────────────────
 
async function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) { resolve(); return; }
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error(`Failed to load: ${src}`));
    document.head.appendChild(s);
  });
}
 
export async function initGoogleCalendar() {
  if (!GOOGLE_CLIENT_ID || !GOOGLE_API_KEY) {
    throw new Error("Google Calendar not configured. Add VITE_GOOGLE_CLIENT_ID and VITE_GOOGLE_API_KEY to .env");
  }
 
  await loadScript("https://apis.google.com/js/api.js");
  await loadScript("https://accounts.google.com/gsi/client");
 
  await new Promise((resolve) => window.gapi.load("client", resolve));
 
  await window.gapi.client.init({
    apiKey: GOOGLE_API_KEY,
    discoveryDocs: ["https://www.googleapis.com/discovery/v1/apis/calendar/v3/rest"],
  });
 
  _gapiReady = true;
 
  _tokenClient = window.google.accounts.oauth2.initTokenClient({
    client_id: GOOGLE_CLIENT_ID,
    scope: SCOPES,
    callback: (resp) => {
      if (resp.error) {
        console.error("[calendarTool] Auth error:", resp.error);
        return;
      }
      _accessToken = resp.access_token;
      window.gapi.client.setToken({ access_token: resp.access_token });
    },
  });
 
  return true;
}
 
export function isCalendarConfigured() {
  return Boolean(GOOGLE_CLIENT_ID && GOOGLE_API_KEY);
}
 
export function isCalendarAuthed() {
  return Boolean(_accessToken);
}
 
// ─── Auth ─────────────────────────────────────────────────────────────────────
 
export function requestCalendarAuth() {
  return new Promise((resolve, reject) => {
    if (!_tokenClient) {
      reject(new Error("Google Calendar not initialized. Call initGoogleCalendar() first."));
      return;
    }
    const origCallback = _tokenClient.callback;
    _tokenClient.callback = (resp) => {
      origCallback(resp);
      if (resp.error) reject(new Error(resp.error));
      else resolve(resp.access_token);
    };
    _tokenClient.requestAccessToken({ prompt: "" });
  });
}
 
// ─── Fetch Events ─────────────────────────────────────────────────────────────
 
export async function getUpcomingEvents(maxResults = 10, daysAhead = 14) {
  if (!_gapiReady || !_accessToken) {
    throw new Error("Calendar not authenticated. Please sign in with Google first.");
  }
 
  const timeMin = new Date().toISOString();
  const timeMax = new Date(Date.now() + daysAhead * 86400000).toISOString();
 
  const resp = await window.gapi.client.calendar.events.list({
    calendarId: "primary",
    timeMin,
    timeMax,
    maxResults,
    singleEvents: true,
    orderBy: "startTime",
  });
 
  return resp.result.items || [];
}
 
export function formatEventsForPrompt(events) {
  if (!events?.length) return null;
  const lines = events.map((e) => {
    const start = e.start?.dateTime || e.start?.date || "Unknown time";
    const formatted = new Date(start).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
    return `• ${formatted}: ${e.summary || "Untitled"}${e.description ? " — " + e.description.slice(0, 80) : ""}`;
  });
  return `## Upcoming Calendar Events\n${lines.join("\n")}`;
}
 
// ─── Create Events ────────────────────────────────────────────────────────────
 
export async function createCalendarEvent({ title, description = "", startISO, endISO, reminderMinutes = 60 }) {
  if (!_gapiReady || !_accessToken) {
    throw new Error("Calendar not authenticated.");
  }
 
  const event = {
    summary: title,
    description,
    start: { dateTime: startISO, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
    end:   { dateTime: endISO,   timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
    reminders: {
      useDefault: false,
      overrides: [
        { method: "popup", minutes: reminderMinutes },
        { method: "email", minutes: reminderMinutes },
      ],
    },
  };
 
  const resp = await window.gapi.client.calendar.events.insert({
    calendarId: "primary",
    resource: event,
  });
 
  return resp.result;
}
 
// ─── AI-assisted event creation ───────────────────────────────────────────────
// Parses natural language via the WebLLM engine to create events
 
export async function createEventFromPrompt(engine, prompt) {
  if (!engine) throw new Error("WebLLM model is not ready.");
 
  const now = new Date().toISOString();
 
  const result = await engine.chat.completions.create({
    messages: [
      {
        role: "system",
        content: `You are a calendar assistant. Current time: ${now}.
Return ONLY valid JSON with these keys:
{
  "title": "",
  "description": "",
  "startISO": "",
  "endISO": "",
  "reminderMinutes": 60
}
Rules:
- startISO and endISO must be valid ISO 8601 datetime strings.
- If no end time given, assume 1 hour duration.
- If no date given, assume today or the nearest future date.
- Do not include markdown fences or explanations.`,
      },
      { role: "user", content: prompt },
    ],
    temperature: 0.1,
    max_tokens: 300,
  });
 
  const text = result?.choices?.[0]?.message?.content || "";
  const raw = text.trim().replace(/```json|```/g, "").trim();
 
  try {
    const parsed = JSON.parse(raw);
    return await createCalendarEvent(parsed);
  } catch {
    throw new Error("Could not parse event details from your description. Please be more specific.");
  }
}
 
// ─── Study Plan Generator ─────────────────────────────────────────────────────
 
export async function createStudyPlan(engine, subject, examDateISO, hoursPerDay = 2) {
  if (!engine) throw new Error("WebLLM model is not ready.");
  if (!_gapiReady || !_accessToken) throw new Error("Calendar not authenticated.");
 
  const today = new Date();
  const examDate = new Date(examDateISO);
  const daysLeft = Math.max(1, Math.floor((examDate - today) / 86400000));
 
  const result = await engine.chat.completions.create({
    messages: [
      {
        role: "system",
        content: `You are a study plan creator. Today is ${today.toISOString()}.
Return ONLY a JSON array of study session objects:
[{ "title": "", "description": "", "startISO": "", "endISO": "" }]
Each session should be ${hoursPerDay} hour(s) per day. No markdown fences.`,
      },
      {
        role: "user",
        content: `Create a ${daysLeft}-day study plan for "${subject}" with exam on ${examDateISO}. ${hoursPerDay} hours/day.`,
      },
    ],
    temperature: 0.2,
    max_tokens: 1000,
  });
 
  const text = result?.choices?.[0]?.message?.content || "";
  const raw = text.trim().replace(/```json|```/g, "").trim();
 
  let sessions;
  try {
    sessions = JSON.parse(raw);
  } catch {
    throw new Error("Could not generate study plan. Please try with a clearer subject name.");
  }
 
  const created = [];
  for (const session of sessions.slice(0, 20)) {
    try {
      const ev = await createCalendarEvent({ ...session, reminderMinutes: 30 });
      created.push(ev);
    } catch { /* skip individual failures */ }
  }
 
  return created;
}