import { useEffect, useState, useRef, useCallback, memo } from "react";
import { loadAI, askAI, stopAI, checkModelCache, debugCache, clearModelCache } from "./ai";
import { initEmbedder, ingestDocument, getSavedDocs, deleteDocument, clearAllDocuments } from "./rag";
import { getMemory, clearMemory, clearHistory, getHistory } from "./memory";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";

// ─── Supabase Sync ─────────────────────────────────────────────────────────
import {
  getCurrentUser,
  pushToSupabase,
  pushDebounced,
  pushNow,
  pullFromSupabase,
  isSupabaseConfigured,
} from "./lib/supabaseSync";
import SupabaseAuthModal from "./components/SupabaseAuthModal";

// ─── Email Composer (WebLLM + EmailJS) ────────────────────────────────────
import EmailComposerModal from "./components/EmailComposerModal";
import AssignmentModal from "./components/AssignmentModal";
import { initMCP } from "./mcp/index.js";

// ─── Global Styles ────────────────────────────────────────────────────────
const globalStyles = `
  @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600&family=JetBrains+Mono:wght@400;500&display=swap');
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  :root {
    --bg-base: #0d0d0f; --bg-sidebar: #111114; --bg-chat: #16161a;
    --bg-input: #1e1e24; --bg-user-bubble: #2563eb; --bg-ai-bubble: #1e1e28;
    --bg-hover: #1c1c22; --bg-code: #0d1117; --bg-code-header: #161b22;
    --bg-panel: #131318; --bg-tag: #1a1a24;
    --border: rgba(255,255,255,0.07); --border-input: rgba(255,255,255,0.12);
    --border-code: rgba(255,255,255,0.1); --border-accent: rgba(59,130,246,0.3);
    --text-primary: #f0f0f4; --text-secondary: #8b8b9a; --text-muted: #4a4a5a;
    --accent: #3b82f6; --accent-glow: rgba(59,130,246,0.2);
    --accent2: #6366f1; --accent2-glow: rgba(99,102,241,0.2);
    --stop-color: #ef4444; --stop-glow: rgba(239,68,68,0.2);
    --success: #22c55e; --success-bg: rgba(34,197,94,0.08);
    --warning: #f59e0b; --warning-bg: rgba(245,158,11,0.08);
    --rag-color: #a78bfa; --rag-bg: rgba(167,139,250,0.08);
    --mem-color: #34d399; --mem-bg: rgba(52,211,153,0.08);
    --font-main: 'DM Sans', sans-serif; --font-mono: 'JetBrains Mono', monospace;
    --r-sm: 8px; --r-md: 14px; --r-lg: 20px; --r-xl: 28px;
    --t: 0.18s cubic-bezier(0.4,0,0.2,1);
  }
  html, body, #root { height: 100%; font-family: var(--font-main); background: var(--bg-base); color: var(--text-primary); }
  ::-webkit-scrollbar { width: 4px; height: 4px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: var(--text-muted); border-radius: 4px; }
  @keyframes fadeUp { from { opacity:0; transform:translateY(8px); } to { opacity:1; transform:translateY(0); } }
  @keyframes pulse-dot { 0%,80%,100% { transform:scale(0.6);opacity:.4; } 40% { transform:scale(1);opacity:1; } }
  @keyframes spin { to { transform:rotate(360deg); } }
  @keyframes stopPulse { 0%,100%{box-shadow:0 0 0 0 var(--stop-glow);} 50%{box-shadow:0 0 0 8px transparent;} }
  @keyframes dropIn { from{opacity:0;transform:scale(.97) translateY(6px);} to{opacity:1;transform:scale(1) translateY(0);} }
  .md-prose { font-size: 14.5px; line-height: 1.75; color: var(--text-primary); word-break: break-word; }
  .md-prose p { margin: 0 0 12px 0; } .md-prose p:last-child { margin-bottom: 0; }
  .md-prose h1,.md-prose h2,.md-prose h3,.md-prose h4 { font-weight:600; margin:20px 0 8px; line-height:1.3; }
  .md-prose h1{font-size:20px;} .md-prose h2{font-size:17px;} .md-prose h3{font-size:15px;}
  .md-prose ul,.md-prose ol { margin:8px 0 12px; padding-left:22px; }
  .md-prose li { margin:4px 0; line-height:1.7; } .md-prose li::marker { color:var(--text-muted); }
  .md-prose strong { font-weight:600; color:#fff; } .md-prose em { font-style:italic; color:var(--text-secondary); }
  .md-prose a { color:var(--accent); text-decoration:underline; text-underline-offset:3px; }
  .md-prose blockquote { border-left:3px solid var(--accent); padding:6px 14px; margin:12px 0; color:var(--text-secondary); background:rgba(59,130,246,.05); border-radius:0 6px 6px 0; }
  .md-prose hr { border:none; border-top:1px solid var(--border); margin:16px 0; }
  .md-prose table { width:100%; border-collapse:collapse; margin:12px 0; font-size:13.5px; }
  .md-prose th { background:var(--bg-input); border:1px solid var(--border-code); padding:8px 12px; font-weight:600; font-size:12px; text-transform:uppercase; letter-spacing:.04em; color:var(--text-secondary); }
  .md-prose td { border:1px solid var(--border); padding:8px 12px; vertical-align:top; }
  .md-prose tr:nth-child(even) td { background:rgba(255,255,255,.02); }
  .md-prose code:not(pre code) { background:rgba(255,255,255,.08); border:1px solid rgba(255,255,255,.1); border-radius:4px; padding:2px 6px; font-family:var(--font-mono); font-size:13px; color:#e2a97e; }
  .code-block-wrapper { margin:12px 0; border-radius:10px; overflow:hidden; border:1px solid var(--border-code); }
  .code-block-header { display:flex; align-items:center; justify-content:space-between; padding:8px 14px; background:var(--bg-code-header); border-bottom:1px solid var(--border-code); min-height:38px; }
  .code-lang-label { font-family:var(--font-mono); font-size:11px; font-weight:500; color:var(--text-secondary); letter-spacing:.06em; text-transform:uppercase; }
  .copy-btn { display:inline-flex; align-items:center; gap:5px; padding:4px 10px; border-radius:6px; border:1px solid var(--border-code); background:transparent; color:var(--text-secondary); font-size:11.5px; font-family:var(--font-main); cursor:pointer; transition:all .15s; }
  .copy-btn:hover { background:rgba(255,255,255,.06); color:var(--text-primary); }
  .copy-btn.copied { color:var(--success); border-color:rgba(34,197,94,.3); }
  .code-block-wrapper pre { margin:0!important; border-radius:0!important; background:var(--bg-code)!important; max-height:480px; overflow:auto; }
  .code-block-wrapper code { font-family:var(--font-mono)!important; font-size:13px!important; line-height:1.65!important; }
  .msg-actions { display:flex; gap:6px; margin-top:8px; opacity:0; transition:opacity .15s; }
  .msg-wrapper:hover .msg-actions { opacity:1; }
  .msg-action-btn { display:inline-flex; align-items:center; gap:5px; padding:4px 8px; border-radius:6px; border:1px solid var(--border); background:transparent; color:var(--text-muted); font-size:11.5px; font-family:var(--font-main); cursor:pointer; transition:all .15s; }
  .msg-action-btn:hover { color:var(--text-secondary); background:var(--bg-hover); }
  .msg-action-btn.copied { color:var(--success); }
  .toast { position:fixed; bottom:100px; left:50%; transform:translateX(-50%); padding:8px 16px; border-radius:20px; font-size:12px; display:flex; align-items:center; gap:8px; z-index:999; animation:fadeUp .3s ease both; pointer-events:none; white-space:nowrap; }
  .toast-green { background:#1a2a1a; border:1px solid rgba(34,197,94,.3); color:var(--success); }
  .toast-blue  { background:#1a1a2a; border:1px solid rgba(99,102,241,.3); color:var(--rag-color); }
  .drop-zone { border:2px dashed var(--border); border-radius:var(--r-md); padding:28px 20px; text-align:center; cursor:pointer; transition:all var(--t); background:transparent; }
  .drop-zone:hover,.drop-zone.drag { border-color:var(--rag-color); background:var(--rag-bg); }
  .drop-zone input[type=file] { display:none; }
  .right-panel { width:300px; flex-shrink:0; background:var(--bg-panel); border-left:1px solid var(--border); display:flex; flex-direction:column; overflow:hidden; animation:dropIn .2s ease both; }
  .panel-tab { padding:8px 14px; font-size:12px; font-weight:500; cursor:pointer; border-bottom:2px solid transparent; color:var(--text-muted); transition:all var(--t); background:transparent; border-top:none; border-left:none; border-right:none; font-family:var(--font-main); }
  .panel-tab.active { color:var(--text-primary); border-bottom-color:var(--accent); }
  .panel-tab:hover:not(.active) { color:var(--text-secondary); }
  .sidebar-hide { }
  @media(max-width:640px) { .sidebar-hide { display:none!important; } .right-panel { display:none!important; } }
  .doc-item { display:flex; align-items:center; gap:10px; padding:10px 12px; border-radius:var(--r-sm); background:var(--bg-hover); border:1px solid var(--border); margin-bottom:8px; }
  .doc-item:hover .doc-del { opacity:1; }
  .doc-del { opacity:0; transition:opacity var(--t); }
  .mem-fact { display:flex; align-items:flex-start; gap:8px; padding:8px 10px; border-radius:var(--r-sm); background:var(--bg-hover); border:1px solid var(--border); margin-bottom:6px; }
  .mem-key { font-size:11px; font-weight:600; color:var(--mem-color); text-transform:capitalize; min-width:80px; }
  .mem-val { font-size:13px; color:var(--text-primary); flex:1; word-break:break-word; }
`;

// ─── Icons ──────────────────────────────────────────────────────────────────
const Ic = {
  Brain:    (p) => <svg {...p} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 1v4M12 19v4M4.22 4.22l2.83 2.83M16.95 16.95l2.83 2.83M1 12h4M19 12h4M4.22 19.78l2.83-2.83M16.95 7.05l2.83-2.83"/></svg>,
  Bot:      (p) => <svg {...p} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/><circle cx="9" cy="16" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="16" r="1" fill="currentColor" stroke="none"/></svg>,
  User:     (p) => <svg {...p} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>,
  Send:     (p) => <svg {...p} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>,
  Stop:     (p) => <svg {...p} viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="4" width="16" height="16" rx="2"/></svg>,
  Menu:     (p) => <svg {...p} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" viewBox="0 0 24 24"><path d="M3 6h18M3 12h18M3 18h18"/></svg>,
  Trash:    (p) => <svg {...p} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>,
  Upload:   (p) => <svg {...p} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>,
  File:     (p) => <svg {...p} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>,
  Memory:   (p) => <svg {...p} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>,
  Copy:     (p) => <svg {...p} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>,
  Check:    (p) => <svg {...p} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>,
  DB:       (p) => <svg {...p} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.66 4.03 3 9 3s9-1.34 9-3V5"/><path d="M3 12c0 1.66 4.03 3 9 3s9-1.34 9-3"/></svg>,
  Download: (p) => <svg {...p} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>,
  Close:    (p) => <svg {...p} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="13"/><line x1="6" y1="6" x2="18" y2="13"/></svg>,
  Chat:     (p) => <svg {...p} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>,
  Sparkle:  (p) => <svg {...p} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17l-6.2 4.3 2.4-7.4L2 9.4h7.6z"/></svg>,
  Refresh:  (p) => <svg {...p} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-3"/></svg>,
  Mail:     (p) => <svg {...p} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M4 7l8 6 8-6"/></svg>,
  Cloud:    (p) => <svg {...p} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/></svg>,
};

function Icon({ name, size = 14, color = "currentColor", style = {} }) {
  const C = Ic[name];
  return C ? <C width={size} height={size} color={color} style={style} /> : null;
}

function useCopy(ms = 2000) {
  const [copied, setCopied] = useState(false);
  const copy = useCallback((text) => {
    navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), ms); });
  }, [ms]);
  return [copied, copy];
}

const CodeBlock = memo(({ language, children }) => {
  const [copied, copy] = useCopy();
  const code = String(children).replace(/\n$/, "");
  const langMap = { js:"javascript", ts:"typescript", py:"python", sh:"bash", rb:"ruby", rs:"rust", cs:"csharp" };
  const lang = langMap[language] || language || "text";
  return (
    <div className="code-block-wrapper">
      <div className="code-block-header">
        <span className="code-lang-label">{language || "code"}</span>
        <button className={`copy-btn${copied?" copied":""}`} onClick={() => copy(code)}>
          <Icon name={copied?"Check":"Copy"} size={12}/>{copied?"Copied!":"Copy"}
        </button>
      </div>
      <SyntaxHighlighter language={lang} style={oneDark}
        customStyle={{ margin:0, padding:"16px", background:"#0d1117", fontSize:"13px", lineHeight:"1.65", maxHeight:"480px" }}
        codeTagProps={{ style:{ fontFamily:"var(--font-mono)" } }} wrapLongLines={false}>
        {code}
      </SyntaxHighlighter>
    </div>
  );
});

const MarkdownRenderer = memo(({ content }) => (
  <div className="md-prose">
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
      code({ node, inline, className, children }) {
        const match = /language-(\w+)/.exec(className || "");
        if (!inline && (match || String(children).includes("\n")))
          return <CodeBlock language={match?.[1]}>{children}</CodeBlock>;
        return <code className={className}>{children}</code>;
      },
      pre({ children }) { return <>{children}</>; }
    }}>{content}</ReactMarkdown>
  </div>
));

function TypingDots() {
  return (
    <span style={{ display:"inline-flex", alignItems:"center", gap:4 }}>
      {[0,1,2].map(i => <span key={i} style={{ width:6, height:6, borderRadius:"50%", background:"var(--text-secondary)", animation:`pulse-dot 1.2s ease-in-out ${i*.2}s infinite` }}/>)}
    </span>
  );
}

function StatusBadge({ status, cacheHit }) {
  const isReady = status === "Ready";
  const isError = status.includes("Error") || status.includes("Failed") || status.includes("❌");
  const color   = isReady ? "var(--success)" : isError ? "var(--stop-color)" : "var(--accent)";
  return (
    <span style={{ display:"inline-flex", alignItems:"center", gap:6, padding:"4px 10px", background:`${color}15`, border:`1px solid ${color}30`, borderRadius:20, fontSize:11, fontWeight:500, color, letterSpacing:".02em" }}>
      {!isReady && !isError
        ? <span style={{ width:7, height:7, borderRadius:"50%", border:`1.5px solid ${color}`, borderTopColor:"transparent", animation:"spin 0.8s linear infinite", display:"inline-block" }}/>
        : <span style={{ width:7, height:7, borderRadius:"50%", background:color, display:"inline-block" }}/>
      }
      {status}
    </span>
  );
}

function Toast({ msg, type = "green" }) {
  if (!msg) return null;
  return <div className={`toast toast-${type}`}>{msg}</div>;
}

const Message = memo(({ msg }) => {
  const [copied, copy] = useCopy();
  const isUser     = msg.role === "user";
  const isThinking = msg.text === "thinking...";
  return (
    <div className="msg-wrapper" style={{ display:"flex", gap:10, marginBottom:20, flexDirection:isUser?"row-reverse":"row", alignItems:"flex-start", animation:"fadeUp .25s ease both" }}>
      <div style={{ width:30, height:30, borderRadius:"50%", background:isUser?"var(--bg-user-bubble)":"var(--bg-ai-bubble)", border:"1px solid var(--border)", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0, marginTop:2 }}>
        <Icon name={isUser?"User":"Bot"} size={13} color={isUser?"#93c5fd":"var(--text-secondary)"}/>
      </div>
      <div style={{ maxWidth:"78%", minWidth:0 }}>
        <div style={{ background:isUser?"var(--bg-user-bubble)":"var(--bg-ai-bubble)", borderRadius:isUser?"18px 4px 18px 18px":"4px 18px 18px 18px", padding:"10px 15px", border:"1px solid var(--border)", fontSize:14.5 }}>
          {isThinking ? <TypingDots/> : isUser ? <span style={{ color:"#eff6ff", lineHeight:1.7, whiteSpace:"pre-wrap" }}>{msg.text}</span> : <MarkdownRenderer content={msg.text}/>}
        </div>
        {!isUser && !isThinking && (
          <div className="msg-actions">
            <button className={`msg-action-btn${copied?" copied":""}`} onClick={() => copy(msg.text)}>
              <Icon name={copied?"Check":"Copy"} size={11}/>{copied?"Copied":"Copy"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
});

function RAGPanel({ docs, onIngest, onDelete, onClearAll, embedReady, ragStatus }) {
  const inputRef = useRef(null);
  const [drag, setDrag] = useState(false);
  const handleFiles = (files) => { Array.from(files).forEach(f => { if (f) onIngest(f); }); };
  return (
    <div style={{ flex:1, overflowY:"auto", padding:"16px" }}>
      {ragStatus && (
        <div style={{ marginBottom:12, padding:"8px 12px", borderRadius:"var(--r-sm)", background:"var(--rag-bg)", border:"1px solid rgba(167,139,250,.2)", color:"var(--rag-color)", fontSize:12 }}>
          {ragStatus}
        </div>
      )}
      <div className={`drop-zone${drag?" drag":""}`}
        onClick={() => inputRef.current?.click()}
        onDragOver={e => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={e => { e.preventDefault(); setDrag(false); handleFiles(e.dataTransfer.files); }}>
        <input ref={inputRef} type="file" accept=".pdf,.txt,.md" multiple onChange={e => handleFiles(e.target.files)}/>
        <Icon name="Upload" size={22} color="var(--rag-color)" style={{ margin:"0 auto 10px", display:"block" }}/>
        <div style={{ fontSize:13, fontWeight:500, color:"var(--text-secondary)", marginBottom:4 }}>Drop files here or click to upload</div>
        <div style={{ fontSize:11.5, color:"var(--text-muted)" }}>PDF, TXT, MD supported</div>
      </div>
      {docs.length > 0 && (
        <div style={{ marginTop:16 }}>
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:10 }}>
            <span style={{ fontSize:11, fontWeight:600, letterSpacing:".07em", color:"var(--text-muted)", textTransform:"uppercase" }}>{docs.length} document{docs.length!==1?"s":""}</span>
            <button onClick={onClearAll} style={{ fontSize:11, color:"var(--stop-color)", background:"transparent", border:"none", cursor:"pointer", fontFamily:"var(--font-main)", opacity:.6 }}
              onMouseEnter={e=>e.currentTarget.style.opacity=1} onMouseLeave={e=>e.currentTarget.style.opacity=.6}>Clear all</button>
          </div>
          {docs.map(d => (
            <div key={d.id} className="doc-item">
              <Icon name="File" size={14} color="var(--rag-color)"/>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontSize:12.5, fontWeight:500, color:"var(--text-primary)", whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>{d.name}</div>
                <div style={{ fontSize:11, color:"var(--text-muted)" }}>{d.chunkCount} chunks</div>
              </div>
              <button className="doc-del" onClick={() => onDelete(d.id)} style={{ background:"transparent", border:"none", cursor:"pointer", color:"var(--stop-color)", padding:4, borderRadius:4, display:"flex" }}>
                <Icon name="Close" size={12}/>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function MemoryPanel({ memory, historyLen, onClearMemory, onClearHistory }) {
  const keys = Object.keys(memory);
  return (
    <div style={{ flex:1, overflowY:"auto", padding:"16px" }}>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:10 }}>
        <span style={{ fontSize:11, fontWeight:600, letterSpacing:".07em", color:"var(--text-muted)", textTransform:"uppercase" }}>Learned about you</span>
        {keys.length > 0 && <button onClick={onClearMemory} style={{ fontSize:11, color:"var(--stop-color)", background:"transparent", border:"none", cursor:"pointer", fontFamily:"var(--font-main)", opacity:.6 }}
          onMouseEnter={e=>e.currentTarget.style.opacity=1} onMouseLeave={e=>e.currentTarget.style.opacity=.6}>Clear</button>}
      </div>
      {keys.length === 0 ? (
        <div style={{ padding:"20px 0", textAlign:"center", color:"var(--text-muted)", fontSize:13 }}>
          <Icon name="Memory" size={24} color="var(--text-muted)" style={{ margin:"0 auto 10px", display:"block", opacity:.4 }}/>
          No facts learned yet.<br/><span style={{ fontSize:12 }}>Tell me your name, job, or preferences.</span>
        </div>
      ) : (
        <div style={{ marginBottom:20 }}>
          {keys.map(k => (
            <div key={k} className="mem-fact">
              <span className="mem-key">{k.replace(/_/g," ")}</span>
              <span className="mem-val">{String(memory[k])}</span>
            </div>
          ))}
        </div>
      )}
      <div style={{ borderTop:"1px solid var(--border)", paddingTop:14, marginTop:4 }}>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:10 }}>
          <span style={{ fontSize:11, fontWeight:600, letterSpacing:".07em", color:"var(--text-muted)", textTransform:"uppercase" }}>Conversation memory</span>
          {historyLen > 0 && <button onClick={onClearHistory} style={{ fontSize:11, color:"var(--stop-color)", background:"transparent", border:"none", cursor:"pointer", fontFamily:"var(--font-main)", opacity:.6 }}
            onMouseEnter={e=>e.currentTarget.style.opacity=1} onMouseLeave={e=>e.currentTarget.style.opacity=.6}>Clear</button>}
        </div>
        <div style={{ padding:"10px 12px", background:"var(--mem-bg)", border:"1px solid rgba(52,211,153,.2)", borderRadius:"var(--r-sm)", fontSize:13 }}>
          <span style={{ color:"var(--mem-color)", fontWeight:600 }}>{Math.floor(historyLen/2)}</span>
          <span style={{ color:"var(--text-secondary)" }}> conversation turns remembered across sessions</span>
        </div>
      </div>
    </div>
  );
}

function RightPanel({ tab, setTab, docs, onIngest, onDelete, onClearAllDocs, embedReady, ragStatus, memory, historyLen, onClearMemory, onClearHistory, onClose }) {
  return (
    <div className="right-panel">
      <div style={{ display:"flex", alignItems:"center", borderBottom:"1px solid var(--border)", background:"var(--bg-sidebar)", flexShrink:0 }}>
        <button className={`panel-tab${tab==="docs"?" active":""}`} onClick={() => setTab("docs")}>
          <span style={{ display:"flex", alignItems:"center", gap:6 }}><Icon name="File" size={12}/>Documents</span>
        </button>
        <button className={`panel-tab${tab==="memory"?" active":""}`} onClick={() => setTab("memory")}>
          <span style={{ display:"flex", alignItems:"center", gap:6 }}><Icon name="Memory" size={12}/>Memory</span>
        </button>
        <div style={{ flex:1 }}/>
        <button onClick={onClose} style={{ padding:"8px 12px", background:"transparent", border:"none", cursor:"pointer", color:"var(--text-muted)", display:"flex" }}>
          <Icon name="Close" size={14}/>
        </button>
      </div>
      {tab === "docs"
        ? <RAGPanel docs={docs} onIngest={onIngest} onDelete={onDelete} onClearAll={onClearAllDocs} embedReady={embedReady} ragStatus={ragStatus}/>
        : <MemoryPanel memory={memory} historyLen={historyLen} onClearMemory={onClearMemory} onClearHistory={onClearHistory}/>
      }
    </div>
  );
}

function Sidebar({ onClear, onDebugCache, onClearCache, historyLen, docsCount, currentUser, onSyncNow, syncStatus }) {
  return (
    <aside className="sidebar-hide" style={{ width:240, flexShrink:0, background:"var(--bg-sidebar)", borderRight:"1px solid var(--border)", display:"flex", flexDirection:"column", padding:"16px 12px" }}>
      <div style={{ fontSize:11, fontWeight:600, letterSpacing:".1em", color:"var(--text-muted)", textTransform:"uppercase", padding:"4px 8px", marginBottom:8 }}>Session</div>
      <div style={{ padding:"9px 12px", borderRadius:"var(--r-sm)", background:"var(--bg-hover)", color:"var(--text-primary)", fontSize:13, border:"1px solid var(--border)", display:"flex", alignItems:"center", gap:8, marginBottom:6 }}>
        <Icon name="Chat" size={14} color="var(--text-secondary)"/>
        <span style={{ flex:1 }}>Current</span>
        {historyLen > 0 && <span style={{ fontSize:10, background:"var(--accent)", color:"#fff", borderRadius:10, padding:"1px 7px", fontWeight:600 }}>{Math.floor(historyLen/2)}</span>}
      </div>
      {docsCount > 0 && (
        <div style={{ padding:"8px 12px", borderRadius:"var(--r-sm)", color:"var(--rag-color)", fontSize:12, display:"flex", alignItems:"center", gap:7, marginBottom:6 }}>
          <Icon name="File" size={12} color="var(--rag-color)"/>{docsCount} doc{docsCount!==1?"s":""} indexed
        </div>
      )}
      {isSupabaseConfigured() && (
        <div style={{ padding:"8px 12px", borderRadius:"var(--r-sm)", border:"1px solid var(--border)", fontSize:12, display:"flex", alignItems:"center", gap:7, marginBottom:6, color: currentUser ? "var(--success)" : "var(--text-muted)" }}>
          <Icon name="Cloud" size={12} color={currentUser ? "var(--success)" : "var(--text-muted)"}/>
          <span style={{ flex:1 }}>{currentUser ? `Synced: ${currentUser.email?.split("@")[0]}` : "Not synced"}</span>
          {currentUser && (
            <button onClick={onSyncNow} title="Sync now" style={{ background:"transparent", border:"none", cursor:"pointer", color:"var(--text-muted)", padding:0, display:"flex" }}>
              <Icon name="Refresh" size={11}/>
            </button>
          )}
        </div>
      )}
      <div style={{ flex:1 }}/>
      <div style={{ marginBottom:8, display:"flex", flexDirection:"column", gap:6 }}>
        <div style={{ fontSize:10, fontWeight:600, letterSpacing:".08em", color:"var(--text-muted)", textTransform:"uppercase", padding:"0 4px" }}>Dev</div>
        <button onClick={onDebugCache} style={{ padding:"7px 12px", background:"transparent", border:"1px solid var(--border)", borderRadius:"var(--r-sm)", color:"var(--text-muted)", fontSize:12, cursor:"pointer", display:"flex", alignItems:"center", gap:7, fontFamily:"var(--font-main)" }}
          onMouseEnter={e=>{ e.currentTarget.style.background="var(--bg-hover)"; e.currentTarget.style.color="var(--text-secondary)"; }}
          onMouseLeave={e=>{ e.currentTarget.style.background="transparent"; e.currentTarget.style.color="var(--text-muted)"; }}>
          <Icon name="DB" size={12}/>Debug Cache
        </button>
        <button onClick={onClearCache} style={{ padding:"7px 12px", background:"transparent", border:"1px solid rgba(239,68,68,.2)", borderRadius:"var(--r-sm)", color:"rgba(239,68,68,.5)", fontSize:12, cursor:"pointer", display:"flex", alignItems:"center", gap:7, fontFamily:"var(--font-main)" }}
          onMouseEnter={e=>{ e.currentTarget.style.background="rgba(239,68,68,.06)"; e.currentTarget.style.color="var(--stop-color)"; }}
          onMouseLeave={e=>{ e.currentTarget.style.background="transparent"; e.currentTarget.style.color="rgba(239,68,68,.5)"; }}>
          <Icon name="Download" size={12}/>Clear Model Cache
        </button>
      </div>
      <button onClick={onClear} style={{ padding:"9px 12px", background:"transparent", border:"1px solid var(--border)", borderRadius:"var(--r-sm)", color:"var(--text-secondary)", fontSize:13, cursor:"pointer", display:"flex", alignItems:"center", gap:8, fontFamily:"var(--font-main)" }}
        onMouseEnter={e=>e.currentTarget.style.background="var(--bg-hover)"}
        onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
        <Icon name="Trash" size={14}/>Clear Chat
      </button>
    </aside>
  );
}

// ─── App ─────────────────────────────────────────────────────────────────────
export default function App() {
  const [input, setInput]         = useState("");
  const [chat, setChat]           = useState(() => {
    const h = getHistory();
    return h.map(m => ({ role: m.role === "assistant" ? "ai" : "user", text: m.content }));
  });
  const [status, setStatus]       = useState("Starting...");
  const [loading, setLoading]     = useState(false);
  const [showSidebar, setShowSidebar] = useState(true);
  const [cacheHit, setCacheHit]   = useState(false);
  const [toast, setToast]         = useState({ msg:"", type:"green" });

  // Modals
  const [showEmailComposer, setShowEmailComposer] = useState(false);
  const [showAuth, setShowAuth]         = useState(false);
  const [showAssignments, setShowAssignments] = useState(false);

  // Feature 1: Supabase
  const [currentUser, setCurrentUser] = useState(null);
  const [syncStatus, setSyncStatus]   = useState("");

  // Right panel
  const [showPanel, setShowPanel] = useState(false);
  const [panelTab, setPanelTab]   = useState("docs");

  // RAG
  const [docs, setDocs]           = useState(() => getSavedDocs());
  const [embedReady, setEmbedReady] = useState(false);
  const [ragStatus, setRagStatus] = useState("");

  // Memory
  const [memory, setMemory]       = useState(() => getMemory());
  const [historyLen, setHistoryLen] = useState(() => getHistory().length);

  const bottomRef   = useRef(null);
  const inputRef    = useRef(null);
  const chatRef     = useRef(null);
  const scrollingRef = useRef(false);
  const MODEL_NAME  = "Llama-3.2-1B-Instruct";

  useEffect(() => {
    const tag = document.createElement("style");
    tag.textContent = globalStyles;
    document.head.appendChild(tag);
    return () => document.head.removeChild(tag);
  }, []);

  // ── Init AI
  useEffect(() => {
    (async () => {
      let cacheState = "empty";
      try { cacheState = await checkModelCache(); } catch { cacheState = "empty"; }
      setCacheHit(cacheState === "cached");
      await loadAI((s) => {
        setStatus(s);
        if (s === "Ready" && cacheState === "cached") showToast("Model loaded from cache", "green");
      });
    })();
  }, []);

  useEffect(() => {
    initEmbedder((msg) => setRagStatus(msg))
      .then(() => { setEmbedReady(true); setRagStatus(""); })
      .catch(() => { setEmbedReady(true); setRagStatus("✅ Documents RAG ready"); });
  }, []);

  // ── MCP Initialization
  useEffect(() => {
    initMCP().catch(console.error);
  }, []);

  // ── Feature 1: Check Supabase session on load
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    getCurrentUser().then(user => {
      if (user) {
        setCurrentUser(user);
        pullFromSupabase().then(() => {
          refreshMemory();
          setDocs(getSavedDocs());
        });
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!scrollingRef.current)
      bottomRef.current?.scrollIntoView({ behavior:"smooth", block:"end" });
  }, [chat]);

  useEffect(() => {
    const el = chatRef.current;
    if (!el) return;
    const fn = () => { scrollingRef.current = el.scrollHeight - el.scrollTop - el.clientHeight > 120; };
    el.addEventListener("scroll", fn, { passive:true });
    return () => el.removeEventListener("scroll", fn);
  }, []);

  const showToast = (msg, type = "green") => {
    setToast({ msg, type });
    setTimeout(() => setToast({ msg:"", type:"green" }), 3000);
  };

  const refreshMemory = () => {
    setMemory(getMemory());
    setHistoryLen(getHistory().length);
  };

  // ── Manual sync now
  const handleSyncNow = useCallback(async () => {
    setSyncStatus("Syncing…");
    const result = await pushToSupabase();
    setSyncStatus(result.ok ? "Synced!" : "Sync failed");
    showToast(result.ok ? "☁️ Synced to cloud" : "⚠️ Sync failed: " + result.reason, result.ok ? "green" : "blue");
    setTimeout(() => setSyncStatus(""), 3000);
  }, []);

  // ── Send message
  const sendMessage = useCallback(async () => {
    if (!input.trim() || loading) return;
    const message = input;
    setInput("");
    setLoading(true);
    scrollingRef.current = false;
    if (inputRef.current) inputRef.current.style.height = "auto";

    setChat(prev => [...prev, { role:"user", text:message }, { role:"ai", text:"thinking..." }]);

    await askAI(message, (updated) => {
  setChat(prev => {
    const copy = [...prev];
    copy[copy.length-1] = { role:"ai", text:updated };
    return copy;
  });
}, currentUser)

    setLoading(false);
    refreshMemory();

    pushDebounced(1500);

    setTimeout(() => inputRef.current?.focus(), 50);
  }, [input, loading]);

  const handleStop = useCallback(() => {
    stopAI();
    setLoading(false);
    setChat(prev => {
      const copy = [...prev];
      const last = copy[copy.length-1];
      if (last?.role === "ai") copy[copy.length-1] = { ...last, text:(last.text||"")+"\n\n*Generation stopped.*" };
      return copy;
    });
  }, []);

  const handleKeyDown = useCallback((e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  }, [sendMessage]);

  const clearChat = () => {
    setChat([]);
    clearHistory();
    setHistoryLen(0);
  };

  // ── RAG: ingest
  const handleIngest = useCallback(async (file) => {
    if (!embedReady) { showToast("Embedding model not ready yet", "blue"); return; }
    try {
      await ingestDocument(file, (msg) => setRagStatus(msg));
      setDocs(getSavedDocs());
      setRagStatus("");
      showToast(`✅ "${file.name}" indexed`, "blue");

      if (currentUser && isSupabaseConfigured()) {
        setRagStatus("☁️ Syncing to cloud…");
        const result = await pushNow();
        setRagStatus(result.ok ? "☁️ Synced to cloud ✅" : "⚠️ Sync failed — data saved locally");
        setTimeout(() => setRagStatus(""), 3000);
      }
    } catch (err) {
      setRagStatus(`❌ ${err.message}`);
    }
  }, [embedReady, currentUser]);

  const handleDeleteDoc = useCallback(async (docId) => {
    await deleteDocument(docId);
    setDocs(getSavedDocs());
    pushDebounced(1500);
  }, []);

  const handleClearDocs = useCallback(async () => {
    if (!confirm("Remove all indexed documents?")) return;
    await clearAllDocuments();
    setDocs([]);
    pushDebounced(1500);
  }, []);

  const handleClearMemory  = () => { clearMemory(); setMemory({}); pushDebounced(1500); };
  const handleClearHistory = () => { clearHistory(); clearChat(); pushDebounced(1500); };

  const handleDebugCache = useCallback(async () => { await debugCache(); alert("Cache info in DevTools console (F12)"); }, []);
  const handleClearCache = useCallback(async () => {
    if (!confirm("Clear model cache? Will re-download next time.")) return;
    await clearModelCache(); setCacheHit(false); alert("Cache cleared. Reload page.");
  }, []);

  const openDocPanel = () => { setPanelTab("docs");   setShowPanel(true); };
  const openMemPanel = () => { setPanelTab("memory"); setShowPanel(true); };
  const openEmailComposer = () => { setShowEmailComposer(true); };

  return (
    <div style={{ display:"flex", height:"100vh", overflow:"hidden", background:"var(--bg-base)" }}>
      <Toast msg={toast.msg} type={toast.type}/>

      <EmailComposerModal
        open={showEmailComposer}
        initialPrompt={input}
        onClose={() => setShowEmailComposer(false)}
        onSent={() => showToast("✉️ Email sent via EmailJS", "green")}
      />

      <SupabaseAuthModal
        open={showAuth}
        onClose={() => setShowAuth(false)}
        onAuth={(user) => {
          setCurrentUser(user);
          if (user) {
            showToast("☁️ Signed in & syncing", "green");
            refreshMemory();
            setDocs(getSavedDocs());
          }
        }}
        currentUser={currentUser}
      />

      <AssignmentModal
        open={showAssignments}
        onClose={() => setShowAssignments(false)}
        currentUser={currentUser}
        onChanged={() => {
          setDocs(getSavedDocs());
          refreshMemory();
        }}
      />

      {showSidebar && (
        <Sidebar
          onClear={clearChat} onDebugCache={handleDebugCache} onClearCache={handleClearCache}
          historyLen={historyLen} docsCount={docs.length}
          currentUser={currentUser} onSyncNow={handleSyncNow} syncStatus={syncStatus}
        />
      )}

      <div style={{ flex:1, display:"flex", flexDirection:"column", overflow:"hidden" }}>
        <header style={{ height:58, display:"flex", alignItems:"center", padding:"0 16px", borderBottom:"1px solid var(--border)", background:"var(--bg-sidebar)", gap:10, flexShrink:0 }}>
          <button onClick={() => setShowSidebar(s=>!s)} style={{ width:32, height:32, borderRadius:"var(--r-sm)", background:"transparent", border:"1px solid var(--border)", color:"var(--text-secondary)", cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}
            onMouseEnter={e=>e.currentTarget.style.background="var(--bg-hover)"}
            onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
            <Icon name="Menu" size={14}/>
          </button>

          <div style={{ display:"flex", alignItems:"center", gap:9 }}>
            <div style={{ width:28, height:28, borderRadius:8, background:"#1e3a5f", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>
              <Icon name="Brain" size={16} color="#60a5fa"/>
            </div>
            <span style={{ fontWeight:600, fontSize:15, letterSpacing:"-.01em" }}>WebLLM LMS Assistant</span>
          </div>

          <div style={{ flex:1 }}/>

          <button onClick={openDocPanel} style={{ display:"flex", alignItems:"center", gap:6, padding:"6px 12px", borderRadius:"var(--r-sm)", background:docs.length?"var(--rag-bg)":"transparent", border:`1px solid ${docs.length?"rgba(167,139,250,.3)":"var(--border)"}`, color:docs.length?"var(--rag-color)":"var(--text-secondary)", fontSize:12, fontWeight:500, cursor:"pointer", fontFamily:"var(--font-main)", flexShrink:0 }}
            onMouseEnter={e=>{ e.currentTarget.style.background="var(--rag-bg)"; e.currentTarget.style.color="var(--rag-color)"; }}
            onMouseLeave={e=>{ if(!docs.length){ e.currentTarget.style.background="transparent"; e.currentTarget.style.color="var(--text-secondary)"; } }}>
            <Icon name="Upload" size={12}/>{docs.length ? `${docs.length} doc${docs.length!==1?"s":""}` : "Upload docs"}
          </button>

          <button onClick={openMemPanel} style={{ display:"flex", alignItems:"center", gap:6, padding:"6px 12px", borderRadius:"var(--r-sm)", background:Object.keys(memory).length?"var(--mem-bg)":"transparent", border:`1px solid ${Object.keys(memory).length?"rgba(52,211,153,.3)":"var(--border)"}`, color:Object.keys(memory).length?"var(--mem-color)":"var(--text-secondary)", fontSize:12, fontWeight:500, cursor:"pointer", fontFamily:"var(--font-main)", flexShrink:0 }}
            onMouseEnter={e=>{ e.currentTarget.style.background="var(--mem-bg)"; e.currentTarget.style.color="var(--mem-color)"; }}
            onMouseLeave={e=>{ if(!Object.keys(memory).length){ e.currentTarget.style.background="transparent"; e.currentTarget.style.color="var(--text-secondary)"; } }}>
            <Icon name="Memory" size={12}/>{Object.keys(memory).length ? `${Object.keys(memory).length} facts` : "Memory"}
          </button>

          <button onClick={openEmailComposer} style={{ display:"flex", alignItems:"center", gap:6, padding:"6px 12px", borderRadius:"var(--r-sm)", background:"transparent", border:"1px solid var(--border)", color:"var(--text-secondary)", fontSize:12, fontWeight:500, cursor:"pointer", fontFamily:"var(--font-main)", flexShrink:0 }}
            onMouseEnter={e=>{ e.currentTarget.style.background="var(--bg-hover)"; e.currentTarget.style.color="var(--text-primary)"; }}
            onMouseLeave={e=>{ e.currentTarget.style.background="transparent"; e.currentTarget.style.color="var(--text-secondary)"; }}>
            <Icon name="Mail" size={12}/>Compose Email
          </button>

          <button
            onClick={() => setShowAssignments(true)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "6px 12px",
              borderRadius: "var(--r-sm)",
              background: "transparent",
              border: "1px solid var(--border)",
              color: "var(--text-secondary)",
              fontSize: 12,
              fontWeight: 500,
              cursor: "pointer",
              fontFamily: "var(--font-main)",
              flexShrink: 0,
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "var(--bg-hover)";
              e.currentTarget.style.color = "var(--text-primary)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "transparent";
              e.currentTarget.style.color = "var(--text-secondary)";
            }}
          >
            <Icon name="File" size={12} />
            Assignments
          </button>

          <button onClick={() => setShowAuth(true)} style={{ display:"flex", alignItems:"center", gap:6, padding:"6px 12px", borderRadius:"var(--r-sm)", background: currentUser ? "rgba(34,197,94,.08)" : "transparent", border:`1px solid ${currentUser ? "rgba(34,197,94,.3)" : "var(--border)"}`, color: currentUser ? "var(--success)" : "var(--text-secondary)", fontSize:12, fontWeight:500, cursor:"pointer", fontFamily:"var(--font-main)", flexShrink:0 }}
            onMouseEnter={e=>{ e.currentTarget.style.background="var(--bg-hover)"; }}
            onMouseLeave={e=>{ e.currentTarget.style.background = currentUser ? "rgba(34,197,94,.08)" : "transparent"; }}>
            <Icon name="Cloud" size={12} color={currentUser ? "var(--success)" : "currentColor"}/>
            {currentUser ? "Synced" : "Sync"}
          </button>

          {status === "Ready" && (
            <span style={{ display:"inline-flex", alignItems:"center", gap:5, padding:"3px 9px", background:cacheHit?"rgba(34,197,94,.08)":"rgba(59,130,246,.08)", border:`1px solid ${cacheHit?"rgba(34,197,94,.2)":"rgba(59,130,246,.2)"}`, borderRadius:20, fontSize:10.5, fontWeight:500, color:cacheHit?"var(--success)":"var(--accent)" }}>
              <Icon name={cacheHit?"DB":"Download"} size={11} color={cacheHit?"var(--success)":"var(--accent)"}/>
              {cacheHit?"From cache":"Downloaded"}
            </span>
          )}
          <span style={{ padding:"4px 10px", background:"var(--bg-input)", border:"1px solid var(--border)", borderRadius:20, fontSize:11, fontWeight:500, color:"var(--text-secondary)", fontFamily:"var(--font-mono)", flexShrink:0 }}>
            {MODEL_NAME}
          </span>
          <StatusBadge status={status} cacheHit={cacheHit}/>
        </header>

        <div style={{ flex:1, display:"flex", overflow:"hidden" }}>
          <main ref={chatRef} style={{ flex:1, overflowY:"auto", padding:"24px 0", background:"var(--bg-chat)" }}>
            <div style={{ maxWidth:780, margin:"0 auto", padding:"0 20px" }}>
              {chat.length === 0 && (
                <div style={{ display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", height:"calc(100vh - 220px)", gap:16, opacity:.4, textAlign:"center" }}>
                  <Icon name="Sparkle" size={44} color="var(--text-secondary)"/>
                  <div style={{ fontSize:20, fontWeight:600 }}>Start a conversation</div>
                  <div style={{ fontSize:14, color:"var(--text-secondary)", maxWidth:340, lineHeight:1.6 }}>
                    Powered by WebLLM · fully private · cloud sync · Email assistant
                  </div>
                  <div style={{ display:"flex", gap:10, marginTop:4, flexWrap:"wrap", justifyContent:"center" }}>
                    {[
                      { label:"Upload a doc", icon:"Upload",   action: openDocPanel },
                      { label:"View memory",  icon:"Memory",   action: openMemPanel },
                      { label:"Compose Email",icon:"Mail",     action: openEmailComposer },
                      { label:"Assignments", icon:"File", action: () => setShowAssignments(true) },
                      { label:"Cloud Sync",   icon:"Cloud",    action: () => setShowAuth(true) },
                    ].map(b => (
                      <button key={b.label} onClick={b.action} style={{ display:"flex", alignItems:"center", gap:7, padding:"8px 16px", borderRadius:20, border:"1px solid var(--border)", background:"var(--bg-hover)", color:"var(--text-secondary)", fontSize:12.5, cursor:"pointer", fontFamily:"var(--font-main)" }}
                        onMouseEnter={e=>{ e.currentTarget.style.color="var(--text-primary)"; e.currentTarget.style.borderColor="rgba(255,255,255,.15)"; }}
                        onMouseLeave={e=>{ e.currentTarget.style.color="var(--text-secondary)"; e.currentTarget.style.borderColor="var(--border)"; }}>
                        <Icon name={b.icon} size={13}/>{b.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {chat.map((msg, i) => <Message key={i} msg={msg}/>)}
              <div ref={bottomRef} style={{ height:8 }}/>
            </div>
          </main>

          {showPanel && (
            <RightPanel
              tab={panelTab} setTab={setPanelTab}
              docs={docs} onIngest={handleIngest} onDelete={handleDeleteDoc} onClearAllDocs={handleClearDocs}
              embedReady={embedReady} ragStatus={ragStatus}
              memory={memory} historyLen={historyLen}
              onClearMemory={handleClearMemory} onClearHistory={handleClearHistory}
              onClose={() => setShowPanel(false)}
            />
          )}
        </div>

        <footer style={{ padding:"14px 20px 18px", background:"var(--bg-chat)", borderTop:"1px solid var(--border)" }}>
          <div style={{ maxWidth:780, margin:"0 auto" }}>
            {loading && (
              <div style={{ display:"flex", alignItems:"center", gap:8, fontSize:12, color:"var(--text-secondary)", marginBottom:10, animation:"fadeUp .2s ease both" }}>
                <span style={{ width:7, height:7, borderRadius:"50%", border:"1.5px solid var(--accent)", borderTopColor:"transparent", animation:"spin .8s linear infinite", display:"inline-block" }}/>
                AI is thinking…
              </div>
            )}
            <div style={{ display:"flex", alignItems:"flex-end", gap:10, background:"var(--bg-input)", border:"1px solid var(--border-input)", borderRadius:"var(--r-xl)", padding:"10px 12px 10px 18px", boxShadow:"0 4px 24px rgba(0,0,0,.3)" }}
              onClick={() => inputRef.current?.focus()}>
              <textarea ref={inputRef} value={input} onChange={e=>setInput(e.target.value)} onKeyDown={handleKeyDown}
                placeholder="Message WebLLM LMS…" rows={1}
                style={{ flex:1, background:"transparent", border:"none", outline:"none", color:"var(--text-primary)", fontSize:14.5, fontFamily:"var(--font-main)", lineHeight:1.6, resize:"none", maxHeight:160, overflowY:"auto", padding:"4px 0" }}
                onInput={e=>{ e.target.style.height="auto"; e.target.style.height=Math.min(e.target.scrollHeight,160)+"px"; }}
              />
              <div style={{ display:"flex", gap:8, alignItems:"center", flexShrink:0 }}>
                <button onClick={openDocPanel} title="Upload document" style={{ width:32, height:32, borderRadius:"50%", background:"transparent", border:"1px solid var(--border)", cursor:"pointer", color:"var(--text-muted)", display:"flex", alignItems:"center", justifyContent:"center" }}
                  onMouseEnter={e=>{ e.currentTarget.style.color="var(--rag-color)"; e.currentTarget.style.borderColor="rgba(167,139,250,.4)"; }}
                  onMouseLeave={e=>{ e.currentTarget.style.color="var(--text-muted)"; e.currentTarget.style.borderColor="var(--border)"; }}>
                  <Icon name="Upload" size={13}/>
                </button>
                {loading && (
                  <button onClick={handleStop} style={{ width:36, height:36, borderRadius:"50%", background:"var(--stop-color)", border:"none", cursor:"pointer", color:"#fff", display:"flex", alignItems:"center", justifyContent:"center", animation:"stopPulse 1.5s ease-in-out infinite" }}
                    onMouseEnter={e=>e.currentTarget.style.transform="scale(1.08)"}
                    onMouseLeave={e=>e.currentTarget.style.transform="scale(1)"}>
                    <Icon name="Stop" size={12}/>
                  </button>
                )}
                <button onClick={sendMessage} disabled={loading||!input.trim()} style={{ width:36, height:36, borderRadius:"50%", background:loading||!input.trim()?"var(--bg-hover)":"var(--accent)", border:"none", cursor:loading||!input.trim()?"not-allowed":"pointer", color:loading||!input.trim()?"var(--text-muted)":"#fff", display:"flex", alignItems:"center", justifyContent:"center", boxShadow:!loading&&input.trim()?"0 4px 12px var(--accent-glow)":"none" }}
                  onMouseEnter={e=>{ if(!loading&&input.trim()) e.currentTarget.style.transform="scale(1.08)"; }}
                  onMouseLeave={e=>e.currentTarget.style.transform="scale(1)"}>
                  <Icon name="Send" size={15}/>
                </button>
              </div>
            </div>
            <div style={{ textAlign:"center", fontSize:11, color:"var(--text-muted)", marginTop:10 }}>
              <kbd style={{ padding:"1px 5px", borderRadius:4, background:"var(--bg-input)", border:"1px solid var(--border)", fontFamily:"var(--font-mono)", fontSize:10 }}>Enter</kbd> to send ·{" "}
              <kbd style={{ padding:"1px 5px", borderRadius:4, background:"var(--bg-input)", border:"1px solid var(--border)", fontFamily:"var(--font-mono)", fontSize:10 }}>Shift+Enter</kbd> new line · Private · WebLLM
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}