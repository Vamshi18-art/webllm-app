import { useEffect, useState } from "react";
import { draftEmailFromPrompt } from "../lib/emailDraft";
import {
  clearEmailConfig,
  loadEmailConfig,
  saveEmailConfig,
  sendEmailWithConfig,
} from "../lib/emailTool";

const EMPTY_CONFIG = {
  serviceId: "service_6m4j1ao",
  templateId: "template_ruymd9t",
  publicKey: "54HVO4F5vQYPkvRrF",
};

const EMPTY_DRAFT = {
  name: "",
  email: "",
  title: "",
  message: "",
};

function Input({ label, value, onChange, placeholder, type = "text" }) {
  return (
    <label style={{ display: "block", marginBottom: 12 }}>
      <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 6, fontWeight: 600 }}>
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
          padding: "10px 12px",
          outline: "none",
          fontSize: 13,
        }}
      />
    </label>
  );
}

function TextArea({ label, value, onChange, placeholder, rows = 5 }) {
  return (
    <label style={{ display: "block", marginBottom: 12 }}>
      <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 6, fontWeight: 600 }}>
        {label}
      </div>
      <textarea
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        rows={rows}
        style={{
          width: "100%",
          background: "var(--bg-input)",
          border: "1px solid var(--border-input)",
          borderRadius: 12,
          color: "var(--text-primary)",
          padding: "10px 12px",
          outline: "none",
          fontSize: 13,
          resize: "vertical",
          lineHeight: 1.6,
        }}
      />
    </label>
  );
}

export default function EmailComposerModal({
  open,
  onClose,
  onSent,
  initialPrompt = "",
}) {
  const [config, setConfig] = useState(EMPTY_CONFIG);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [prompt, setPrompt] = useState(initialPrompt);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;

    const saved = loadEmailConfig();

    setConfig({
      serviceId: saved.serviceId || "",
      templateId: saved.templateId || "",
      publicKey: saved.publicKey || "",
    });

    setDraft(EMPTY_DRAFT);
    setPrompt(initialPrompt || "");
    setBusy(false);
    setStatus("");
    setError("");
  }, [open, initialPrompt]);

  if (!open) return null;

  const handleSaveSettings = () => {
    saveEmailConfig(config);
    setStatus("Settings saved.");
    setError("");
  };

  const handleClearSettings = () => {
    clearEmailConfig();
    setConfig(EMPTY_CONFIG);
    setStatus("Settings cleared.");
    setError("");
  };

  const handleDraft = async () => {
    try {
      setBusy(true);
      setError("");
      setStatus("Drafting email with WebLLM...");

      const result = await draftEmailFromPrompt(prompt);

      setDraft(result);
      setStatus("Draft ready.");
    } catch (err) {
      setError(err?.message || "Failed to draft email.");
      setStatus("");
    } finally {
      setBusy(false);
    }
  };

  const handleSend = async () => {
    try {
      setBusy(true);
      setError("");

      if (!config.serviceId || !config.templateId || !config.publicKey) {
        throw new Error("Fill Service ID, Template ID, and Public Key first.");
      }

      if (!draft.name.trim() || !draft.email.trim() || !draft.title.trim() || !draft.message.trim()) {
        throw new Error("Name, email, title, and message are required.");
      }

      saveEmailConfig(config);

      await sendEmailWithConfig({
        serviceId: config.serviceId,
        templateId: config.templateId,
        publicKey: config.publicKey,
        templateParams: {
          name: draft.name,
          email: draft.email,
          title: draft.title,
          message: draft.message,
        },
      });

      setStatus("Email sent successfully.");
      onSent?.(draft);

      setTimeout(() => onClose?.(), 400);
    } catch (err) {
      setError(err?.message || "Failed to send email.");
      setStatus("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 2000,
        background: "rgba(0,0,0,0.55)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: "min(1100px, 100%)",
          maxHeight: "92vh",
          overflow: "auto",
          borderRadius: 22,
          background: "var(--bg-sidebar)",
          border: "1px solid var(--border)",
          boxShadow: "0 20px 60px rgba(0,0,0,0.45)",
          padding: 18,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700, color: "var(--text-primary)" }}>
              Email Composer
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
              WebLLM drafts the email, EmailJS sends it with your template.
            </div>
          </div>

          <button
            onClick={onClose}
            style={{
              background: "transparent",
              border: "1px solid var(--border)",
              color: "var(--text-secondary)",
              borderRadius: 10,
              padding: "8px 12px",
              cursor: "pointer",
            }}
          >
            Close
          </button>
        </div>

        {error ? (
          <div
            style={{
              marginBottom: 12,
              padding: "10px 12px",
              borderRadius: 12,
              border: "1px solid rgba(239,68,68,.3)",
              background: "rgba(239,68,68,.08)",
              color: "#fca5a5",
              fontSize: 13,
            }}
          >
            {error}
          </div>
        ) : null}

        {status ? (
          <div
            style={{
              marginBottom: 12,
              padding: "10px 12px",
              borderRadius: 12,
              border: "1px solid rgba(59,130,246,.25)",
              background: "rgba(59,130,246,.08)",
              color: "var(--text-secondary)",
              fontSize: 13,
            }}
          >
            {status}
          </div>
        ) : null}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1.2fr .8fr",
            gap: 16,
          }}
        >
          <div>
            <div
              style={{
                border: "1px solid var(--border)",
                borderRadius: 18,
                padding: 16,
                background: "var(--bg-panel)",
                marginBottom: 16,
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}>Draft with WebLLM</div>

              <TextArea
                label="Prompt"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Example: Write a polite email to my professor asking for a 2-day extension."
                rows={5}
              />

              <button
                onClick={handleDraft}
                disabled={busy || !prompt.trim()}
                style={{
                  background: busy || !prompt.trim() ? "var(--bg-hover)" : "var(--accent)",
                  color: busy || !prompt.trim() ? "var(--text-muted)" : "#fff",
                  border: "none",
                  borderRadius: 12,
                  padding: "10px 14px",
                  cursor: busy || !prompt.trim() ? "not-allowed" : "pointer",
                  fontWeight: 600,
                  fontSize: 13,
                }}
              >
                {busy ? "Working..." : "Draft Email"}
              </button>
            </div>

            <div
              style={{
                border: "1px solid var(--border)",
                borderRadius: 18,
                padding: 16,
                background: "var(--bg-panel)",
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}>Edit Draft</div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <Input
                  label="Name"
                  value={draft.name}
                  onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                  placeholder="John Doe"
                />
                <Input
                  label="Email"
                  value={draft.email}
                  onChange={(e) => setDraft((p) => ({ ...p, email: e.target.value }))}
                  placeholder="john@example.com"
                  type="email"
                />
              </div>

              <Input
                label="Title"
                value={draft.title}
                onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                placeholder="Email subject title"
              />

              <TextArea
                label="Message"
                value={draft.message}
                onChange={(e) => setDraft((p) => ({ ...p, message: e.target.value }))}
                placeholder="Email body"
                rows={10}
              />
            </div>
          </div>

          <div>
            <div
              style={{
                border: "1px solid var(--border)",
                borderRadius: 18,
                padding: 16,
                background: "var(--bg-panel)",
                marginBottom: 16,
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}>EmailJS Settings</div>

              <Input
                label="Service ID"
                value={config.serviceId}
                onChange={(e) => setConfig((p) => ({ ...p, serviceId: e.target.value }))}
                placeholder="service_xxxxx"
              />
              <Input
                label="Template ID"
                value={config.templateId}
                onChange={(e) => setConfig((p) => ({ ...p, templateId: e.target.value }))}
                placeholder="template_xxxxx"
              />
              <Input
                label="Public Key"
                value={config.publicKey}
                onChange={(e) => setConfig((p) => ({ ...p, publicKey: e.target.value }))}
                placeholder="your_public_key"
              />

              <div style={{ display: "flex", gap: 10, marginTop: 8, flexWrap: "wrap" }}>
                <button
                  onClick={handleSaveSettings}
                  style={{
                    background: "var(--accent)",
                    color: "#fff",
                    border: "none",
                    borderRadius: 12,
                    padding: "10px 14px",
                    cursor: "pointer",
                    fontWeight: 600,
                    fontSize: 13,
                  }}
                >
                  Save Settings
                </button>

                <button
                  onClick={handleClearSettings}
                  style={{
                    background: "transparent",
                    color: "var(--stop-color)",
                    border: "1px solid rgba(239,68,68,.25)",
                    borderRadius: 12,
                    padding: "10px 14px",
                    cursor: "pointer",
                    fontWeight: 600,
                    fontSize: 13,
                  }}
                >
                  Clear Settings
                </button>
              </div>

              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 12, lineHeight: 1.6 }}>
                Your template should use:
                <br />
                <code>name</code>, <code>email</code>, <code>title</code>, <code>message</code>
              </div>
            </div>

            <div
              style={{
                border: "1px solid var(--border)",
                borderRadius: 18,
                padding: 16,
                background: "var(--bg-panel)",
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 10 }}>Send</div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", lineHeight: 1.7, marginBottom: 14 }}>
                WebLLM writes the draft locally. EmailJS sends it using your template.
              </div>

              <button
                onClick={handleSend}
                disabled={busy}
                style={{
                  width: "100%",
                  background: "var(--success)",
                  color: "#fff",
                  border: "none",
                  borderRadius: 12,
                  padding: "12px 14px",
                  cursor: busy ? "not-allowed" : "pointer",
                  fontWeight: 700,
                  fontSize: 13,
                }}
              >
                {busy ? "Sending..." : "Send Email"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}