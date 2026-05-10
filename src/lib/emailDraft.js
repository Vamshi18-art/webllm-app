import { getEngine } from "../ai";

function extractJsonBlock(text) {
  const raw = String(text || "").trim();

  // 1) Direct parse
  try {
    return JSON.parse(raw);
  } catch {}

  // 2) Fenced JSON
  const fenced = raw.match(/```json\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    try {
      return JSON.parse(fenced[1].trim());
    } catch {}
  }

  // 3) Extract first balanced JSON object
  const start = raw.indexOf("{");
  if (start === -1) {
    throw new Error("WebLLM did not return valid JSON.");
  }

  let inString = false;
  let escape = false;
  let depth = 0;
  let end = -1;

  for (let i = start; i < raw.length; i++) {
    const ch = raw[i];

    if (escape) {
      escape = false;
      continue;
    }

    if (ch === "\\") {
      escape = true;
      continue;
    }

    if (ch === '"') {
      inString = !inString;
      continue;
    }

    if (!inString) {
      if (ch === "{") depth++;
      if (ch === "}") {
        depth--;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
  }

  if (end !== -1) {
    const candidate = raw.slice(start, end + 1);
    try {
      return JSON.parse(candidate);
    } catch {}
  }

  throw new Error("WebLLM did not return valid JSON.");
}

export async function draftEmailFromPrompt(prompt) {
  const engine = getEngine();
  if (!engine) throw new Error("WebLLM model is not ready yet.");

  const messages = [
    {
      role: "system",
      content: `
You are an email drafting assistant.

Return ONLY valid JSON.
Do not use markdown.
Do not explain.
Do not add any extra text.

Use exactly this format:
{
  "name": "",
  "email": "",
  "title": "",
  "message": ""
}

Rules:
- Keep it natural and professional.
- If name or email is not provided, keep them as empty strings.
- "title" should be the email subject.
- "message" should be the email body.
- Return only one JSON object.
      `.trim(),
    },
    {
      role: "user",
      content: prompt,
    },
  ];

  const result = await engine.chat.completions.create({
    messages,
    temperature: 0,
    max_tokens: 300,
  });

  const text = result?.choices?.[0]?.message?.content || "";
  const parsed = extractJsonBlock(text);

  return {
    name: parsed.name || "",
    email: parsed.email || "",
    title: parsed.title || "",
    message: parsed.message || "",
  };
}