import { initGoogleApis, createTokenClient } from "./googleBootstrap";

const GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.modify",
].join(" ");

let _gmailToken = null;
let _gmailGapiReady = false;
let _gmailTokenClient = null;

export async function initGmail() {
  if (_gmailGapiReady && _gmailTokenClient) return true;

  await initGoogleApis();

  _gmailTokenClient = createTokenClient(GMAIL_SCOPES, (resp) => {
    if (resp?.error) {
      console.error("[gmailTool] Auth error:", resp.error);
      return;
    }

    _gmailToken = resp.access_token;
    window.gapi.client.setToken({ access_token: resp.access_token });
  });

  _gmailGapiReady = true;
  return true;
}

export function isGmailConfigured() {
  return Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID && import.meta.env.VITE_GOOGLE_API_KEY);
}

export function isGmailAuthed() {
  return Boolean(_gmailToken);
}

export async function requestGmailAuth() {
  await initGmail();

  return new Promise((resolve, reject) => {
    if (!_gmailTokenClient) {
      reject(new Error("Gmail not initialized."));
      return;
    }

    const originalCallback = _gmailTokenClient.callback;

    _gmailTokenClient.callback = (resp) => {
      try {
        if (typeof originalCallback === "function") {
          originalCallback(resp);
        }
      } catch (e) {
        console.error("[gmailTool] callback error:", e);
      }

      if (resp?.error) {
        reject(new Error(resp.error));
      } else {
        _gmailToken = resp.access_token;
        resolve(resp.access_token);
      }

      _gmailTokenClient.callback = originalCallback;
    };

    _gmailTokenClient.requestAccessToken({ prompt: "consent" });
  });
}

export const gmailLogin = requestGmailAuth;

function base64UrlEncodeUtf8(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function makeRFC2822({ to, subject, body, from = "" }) {
  const nl = "\r\n";
  const raw = [
    from ? `From: ${from}` : "",
    `To: ${to}`,
    `Subject: ${subject}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "",
    body,
  ]
    .filter(Boolean)
    .join(nl);

  return base64UrlEncodeUtf8(raw);
}

export async function sendGmail({ to, subject, body }) {
  if (!_gmailGapiReady || !_gmailToken) {
    throw new Error("Gmail not authenticated. Please sign in with Google first.");
  }

  const raw = makeRFC2822({ to, subject, body });

  const resp = await window.gapi.client.gmail.users.messages.send({
    userId: "me",
    resource: { raw },
  });

  return resp.result;
}

function stripJson(text) {
  return text.trim().replace(/```json|```/g, "").trim();
}

export async function sendGmailFromPrompt(engine, prompt) {
  if (!engine) throw new Error("WebLLM model is not ready.");
  if (!_gmailGapiReady || !_gmailToken) {
    throw new Error("Gmail not authenticated. Please sign in with Google first.");
  }

  const result = await engine.chat.completions.create({
    messages: [
      {
        role: "system",
        content: `You are an email drafting assistant.
Return ONLY valid JSON:
{ "to": "", "subject": "", "body": "" }
Rules:
- to must be a real email address if mentioned
- subject is the email subject
- body is the full email text
- No markdown fences`,
      },
      { role: "user", content: prompt },
    ],
    temperature: 0.2,
    max_tokens: 500,
  });

  const text = result?.choices?.[0]?.message?.content || "";
  const raw = stripJson(text);

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Could not parse email details. Please specify recipient, subject, and message clearly.");
  }

  if (!parsed.to?.includes("@")) {
    throw new Error(`Invalid or missing recipient email: "${parsed.to}". Please include a valid email address.`);
  }

  return sendGmail({
    to: parsed.to,
    subject: parsed.subject || "No Subject",
    body: parsed.body || "",
  });
}

export async function sendBulkGmail(engine, { recipients, promptTemplate }) {
  if (!engine) throw new Error("WebLLM model is not ready.");
  if (!_gmailGapiReady || !_gmailToken) {
    throw new Error("Gmail not authenticated.");
  }

  const results = [];

  for (const recipient of recipients) {
    try {
      const personalizedPrompt = promptTemplate.replace(/\{name\}/g, recipient.name || "Student");

      const result = await engine.chat.completions.create({
        messages: [
          {
            role: "system",
            content:
              'You are an email drafting assistant. Return ONLY valid JSON: { "subject": "", "body": "" }. No markdown fences.',
          },
          { role: "user", content: personalizedPrompt },
        ],
        temperature: 0.2,
        max_tokens: 400,
      });

      const text = result?.choices?.[0]?.message?.content || "";
      const parsed = JSON.parse(stripJson(text));

      await sendGmail({
        to: recipient.email,
        subject: parsed.subject || "No Subject",
        body: parsed.body || "",
      });

      results.push({ email: recipient.email, ok: true });
    } catch (err) {
      results.push({
        email: recipient.email,
        ok: false,
        error: err.message,
      });
    }
  }

  return results;
}

function decodeBase64Url(data) {
  const b64 = data.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function findTextPart(payload) {
  if (!payload) return null;

  if (payload.mimeType === "text/plain" && payload.body?.data) {
    return payload.body.data;
  }

  if (payload.parts?.length) {
    for (const part of payload.parts) {
      const found = findTextPart(part);
      if (found) return found;
    }
  }

  return null;
}

export async function getUnreadEmails(maxResults = 10) {
  if (!_gmailGapiReady || !_gmailToken) {
    throw new Error("Gmail not authenticated.");
  }

  const listResp = await window.gapi.client.gmail.users.messages.list({
    userId: "me",
    q: "is:unread",
    maxResults,
  });

  const msgs = listResp.result.messages || [];
  if (!msgs.length) return [];

  const emails = await Promise.all(
    msgs.map(async (m) => {
      const detail = await window.gapi.client.gmail.users.messages.get({
        userId: "me",
        id: m.id,
        format: "metadata",
        metadataHeaders: ["From", "Subject", "Date"],
      });

      const headers = detail.result.payload?.headers || [];
      const get = (name) => headers.find((h) => h.name === name)?.value || "";

      return {
        id: m.id,
        from: get("From"),
        subject: get("Subject"),
        date: get("Date"),
        snippet: detail.result.snippet || "",
      };
    })
  );

  return emails;
}

export async function getEmailBody(messageId) {
  if (!_gmailGapiReady || !_gmailToken) throw new Error("Gmail not authenticated.");

  const detail = await window.gapi.client.gmail.users.messages.get({
    userId: "me",
    id: messageId,
    format: "full",
  });

  const payload = detail.result.payload;
  const encoded = findTextPart(payload);

  if (encoded) {
    return decodeBase64Url(encoded);
  }

  return detail.result.snippet || "";
}

export async function markAsRead(messageId) {
  if (!_gmailGapiReady || !_gmailToken) throw new Error("Gmail not authenticated.");

  await window.gapi.client.gmail.users.messages.modify({
    userId: "me",
    id: messageId,
    resource: { removeLabelIds: ["UNREAD"] },
  });
}

export async function summarizeEmails(engine, emails) {
  if (!engine) throw new Error("WebLLM model is not ready.");
  if (!emails?.length) return "No unread emails found.";

  const emailList = emails
    .map((e, i) => `${i + 1}. From: ${e.from} | Subject: ${e.subject} | ${e.snippet}`)
    .join("\n");

  const result = await engine.chat.completions.create({
    messages: [
      {
        role: "system",
        content:
          "You are an email assistant. Summarize the following unread emails concisely. Group by priority (urgent first). Be brief and actionable.",
      },
      { role: "user", content: `Unread emails:\n${emailList}` },
    ],
    temperature: 0.3,
    max_tokens: 600,
  });

  return result?.choices?.[0]?.message?.content || "Could not summarize emails.";
}

export function formatEmailsForPrompt(emails) {
  if (!emails?.length) return null;

  const lines = emails.map(
    (e) => `• From: ${e.from} | Subject: ${e.subject}\n  ${e.snippet}`
  );

  return `## Unread Emails (${emails.length})\n${lines.join("\n\n")}`;
}