import { useEffect, useMemo, useRef, useState } from "react";
import {
  listAssignments,
  createAssignment,
  submitAssignment,
  evaluateAssignment,
  assignmentAnalytics,
  getSubmissions,
} from "../mcp/services/assignmentStore.js";
import { supabase } from "../lib/supabaseClient.js";

const panelStyle = {
  position: "fixed",
  inset: 0,
  background: "rgba(0,0,0,0.65)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  zIndex: 9999,
  padding: 16,
};

const modalStyle = {
  width: "min(1200px, 96vw)",
  height: "min(860px, 92vh)",
  background: "#111114",
  border: "1px solid rgba(255,255,255,0.12)",
  borderRadius: 20,
  display: "grid",
  gridTemplateColumns: "320px 1fr",
  overflow: "hidden",
  color: "#f0f0f4",
  boxShadow: "0 30px 80px rgba(0,0,0,0.45)",
};

const sidebarStyle = {
  borderRight: "1px solid rgba(255,255,255,0.08)",
  padding: 16,
  overflowY: "auto",
  background: "#0f0f12",
};

const mainStyle = {
  padding: 16,
  overflowY: "auto",
};

const cardStyle = {
  border: "1px solid rgba(255,255,255,0.08)",
  borderRadius: 14,
  padding: 12,
  background: "rgba(255,255,255,0.03)",
  marginBottom: 12,
};

const inputStyle = {
  width: "100%",
  background: "#1b1b22",
  color: "#f0f0f4",
  border: "1px solid rgba(255,255,255,0.12)",
  borderRadius: 10,
  padding: "10px 12px",
  outline: "none",
  marginTop: 6,
  marginBottom: 12,
};

const buttonStyle = {
  background: "#2563eb",
  color: "#fff",
  border: "none",
  borderRadius: 10,
  padding: "10px 14px",
  cursor: "pointer",
  fontWeight: 600,
};

const secondaryButtonStyle = {
  background: "transparent",
  color: "#f0f0f4",
  border: "1px solid rgba(255,255,255,0.14)",
  borderRadius: 10,
  padding: "10px 14px",
  cursor: "pointer",
  fontWeight: 500,
};

function roleOf(user) {
  const role = user?.user_metadata?.role || user?.app_metadata?.role || "student";
  return String(role).toLowerCase();
}

function prettyDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

export default function AssignmentModal({ open, onClose, currentUser, onChanged }) {
  const role = useMemo(() => roleOf(currentUser), [currentUser]);
  const canTeacher = role === "teacher" || role === "admin";
  const canAdmin = role === "admin";

  const [tab, setTab] = useState("view");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [assignments, setAssignments] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [analytics, setAnalytics] = useState(null);

  const [createForm, setCreateForm] = useState({
    title: "",
    subject: "",
    description: "",
    dueDate: "",
    maxMarks: 100,
  });

  const [submitForm, setSubmitForm] = useState({
    assignmentId: "",
    content: "",
    notes: "",
    file: null,
    fileName: "",
    fileData: null,
    fileType: null,
  });

  const [evaluateForm, setEvaluateForm] = useState({
    submissionId: "",
    marks: "",
    feedback: "",
    status: "graded",
  });

  const fileInputRef = useRef(null);

  const loadAssignments = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const context = {
        role,
        userId: currentUser?.id || (role === "student" ? "anonymous" : null),
      };
      const result = await listAssignments({ filters: { status: "all", limit: 100 }, context });
      const items = result?.assignments || [];
      setAssignments(items);
    } catch (err) {
      setError(err.message || "Failed to load assignments");
    } finally {
      setBusy(false);
    }
  };

  const loadSubmissions = async () => {
    if (!canTeacher) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const context = { role, userId: currentUser?.id };
      const subs = await getSubmissions({ context });
      setSubmissions(subs);
    } catch (err) {
      setError(err.message || "Failed to load submissions");
    } finally {
      setBusy(false);
    }
  };

  const refresh = async () => {
    await loadAssignments();
    if (canTeacher) await loadSubmissions();
    onChanged?.();
  };

  useEffect(() => {
    if (!open) return;
    setError("");
    setMessage("");
    setAnalytics(null);
    setSubmitForm({
      assignmentId: "",
      content: "",
      notes: "",
      file: null,
      fileName: "",
      fileData: null,
      fileType: null,
    });
    setEvaluateForm({
      submissionId: "",
      marks: "",
      feedback: "",
      status: "graded",
    });
    loadAssignments();
    if (canTeacher) loadSubmissions();
  }, [open, role]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const context = {
        userId: currentUser?.id || null,
        role,
      };
      const payload = {
        title: createForm.title.trim(),
        subject: createForm.subject.trim(),
        description: createForm.description.trim(),
        dueDate: new Date(createForm.dueDate).toISOString(),
        maxMarks: Number(createForm.maxMarks) || 100,
        assigneeType: "all",
        assigneeIds: [],
        attachments: [],
        status: "active",
      };
      const created = await createAssignment(payload, context);
      setMessage(`Assignment created: ${created.title}`);
      setCreateForm({
        title: "",
        subject: "",
        description: "",
        dueDate: "",
        maxMarks: 100,
      });
      await refresh();
    } catch (err) {
      setError(err.message || "Failed to create assignment");
    } finally {
      setBusy(false);
    }
  };

  const hasAlreadySubmitted = (assignmentId) => {
    const assignment = assignments.find(a => a.id === assignmentId);
    if (!assignment) return false;
    return assignment.submissionStatus === "submitted" || assignment.submissionStatus === "graded";
  };

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError("File too large (max 5MB)");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      setSubmitForm(prev => ({
        ...prev,
        file,
        fileName: file.name,
        fileData: event.target.result,
        fileType: file.type,
      }));
    };
    reader.onerror = () => setError("Failed to read file");
    reader.readAsDataURL(file);
  };

  const clearFile = () => {
    setSubmitForm(prev => ({
      ...prev,
      file: null,
      fileName: "",
      fileData: null,
      fileType: null,
    }));
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const assignmentId = submitForm.assignmentId.trim();
    if (!assignmentId) {
      setError("Please enter Assignment ID");
      return;
    }
    if (hasAlreadySubmitted(assignmentId)) {
      setError("You have already submitted this assignment. Resubmission is not allowed.");
      return;
    }
    if (!submitForm.content.trim() && !submitForm.fileData) {
      setError("Please provide either text content or a file");
      return;
    }

    setBusy(true);
    setError("");
    setMessage("");
    try {
      const context = {
        userId: currentUser?.id || "anonymous",
        role,
      };
      const payload = {
        assignmentId,
        content: submitForm.content.trim(),
        notes: submitForm.notes.trim(),
        fileName: submitForm.fileName,
        fileData: submitForm.fileData,
        fileType: submitForm.fileType,
        contentType: submitForm.fileData ? "file" : "text",
      };
      const result = await submitAssignment(payload, context);
      setMessage(`Submitted successfully: ${result.id}`);
      setSubmitForm({
        assignmentId: "",
        content: "",
        notes: "",
        file: null,
        fileName: "",
        fileData: null,
        fileType: null,
      });
      if (fileInputRef.current) fileInputRef.current.value = "";
      await refresh();
    } catch (err) {
      setError(err.message || "Failed to submit assignment");
    } finally {
      setBusy(false);
    }
  };

  const handleEvaluate = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const context = {
        userId: currentUser?.id || null,
        role,
      };
      const payload = {
        submissionId: evaluateForm.submissionId.trim(),
        marks: Number(evaluateForm.marks),
        feedback: evaluateForm.feedback.trim(),
        status: evaluateForm.status,
      };
      const result = await evaluateAssignment(payload, context);
      setMessage(`Evaluation saved for submission: ${result.id}`);
      setEvaluateForm({
        submissionId: "",
        marks: "",
        feedback: "",
        status: "graded",
      });
      await refresh();
    } catch (err) {
      setError(err.message || "Failed to evaluate submission");
    } finally {
      setBusy(false);
    }
  };

  const handleAnalytics = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const context = {
        userId: currentUser?.id || null,
        role,
      };
      const result = await assignmentAnalytics({ context });
      setAnalytics(result);
      setMessage("Analytics loaded");
    } catch (err) {
      setError(err.message || "Failed to load analytics");
    } finally {
      setBusy(false);
    }
  };

  const selectSubmissionForEvaluation = (sub) => {
    setEvaluateForm({
      submissionId: sub.id,
      marks: sub.marks !== null && sub.marks !== undefined ? String(sub.marks) : "",
      feedback: sub.feedback || "",
      status: sub.status || "graded",
    });
    setTab("evaluate");
  };

  const selectAssignmentForSubmission = (assignment) => {
    if (hasAlreadySubmitted(assignment.id)) {
      setError(`You have already submitted "${assignment.title}". Resubmission not allowed.`);
      return;
    }
    setSubmitForm(prev => ({
      ...prev,
      assignmentId: assignment.id,
      content: "",
      notes: "",
      file: null,
      fileName: "",
      fileData: null,
      fileType: null,
    }));
    if (fileInputRef.current) fileInputRef.current.value = "";
    setTab("submit");
    setError("");
  };

  const viewFile = async (submission) => {
    const { fileUrl, fileData, fileName, fileType } = submission;
    
    // If we have a stored file path (from Supabase Storage)
    if (fileUrl && !fileUrl.startsWith('data:') && !fileUrl.startsWith('http')) {
      try {
        const { data, error } = await supabase.storage
          .from('assignment-submissions')
          .createSignedUrl(fileUrl, 60); // 60 seconds expiry
        if (error) throw error;
        window.open(data.signedUrl, '_blank');
        return;
      } catch (err) {
        console.warn('Signed URL failed:', err);
      }
    }
    
    // Fallback: try opening as URL if it's a full URL (legacy)
    if (fileUrl && (fileUrl.startsWith('http') || fileUrl.includes('supabase.co'))) {
      window.open(fileUrl, '_blank');
      return;
    }
    
    // Fallback: base64 data (localStorage mode)
    if (fileData) {
      const byteString = atob(fileData.split(',')[1]);
      const mime = fileType || fileData.split(',')[0].split(':')[1].split(';')[0];
      const ab = new ArrayBuffer(byteString.length);
      const ia = new Uint8Array(ab);
      for (let i = 0; i < byteString.length; i++) ia[i] = byteString.charCodeAt(i);
      const blob = new Blob([ab], { type: mime });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
    
    alert('No file attached to this submission');
  };

  if (!open) return null;

  return (
    <div style={panelStyle}>
      <div style={modalStyle}>
        <aside style={sidebarStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
            <div>
              <div style={{ fontSize: 18, fontWeight: 700 }}>Assignments MCP</div>
              <div style={{ fontSize: 12, color: "#8b8b9a", marginTop: 4 }}>
                Role: <b>{role}</b>
              </div>
            </div>
            <button onClick={onClose} style={secondaryButtonStyle}>✕</button>
          </div>

          <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
            <button onClick={() => setTab("view")} style={tab === "view" ? buttonStyle : secondaryButtonStyle}>
              View
            </button>
            {canTeacher && (
              <>
                <button onClick={() => setTab("create")} style={tab === "create" ? buttonStyle : secondaryButtonStyle}>
                  Create
                </button>
                <button onClick={() => setTab("submissions")} style={tab === "submissions" ? buttonStyle : secondaryButtonStyle}>
                  Submissions
                </button>
                <button onClick={() => setTab("evaluate")} style={tab === "evaluate" ? buttonStyle : secondaryButtonStyle}>
                  Evaluate
                </button>
              </>
            )}
            {!canTeacher && (
              <button onClick={() => setTab("submit")} style={tab === "submit" ? buttonStyle : secondaryButtonStyle}>
                Submit
              </button>
            )}
            {canAdmin && (
              <button onClick={() => setTab("analytics")} style={tab === "analytics" ? buttonStyle : secondaryButtonStyle}>
                Analytics
              </button>
            )}
          </div>

          <div style={cardStyle}>
            <div style={{ fontSize: 12, color: "#8b8b9a" }}>Active assignments</div>
            <div style={{ fontSize: 26, fontWeight: 800, marginTop: 6 }}>{assignments.length}</div>
          </div>

          <div style={{ fontSize: 12, color: "#8b8b9a", marginBottom: 8 }}>Assignments list</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {assignments.map((a) => (
              <div
                key={a.id}
                style={{ ...cardStyle, cursor: !canTeacher ? "pointer" : "default" }}
                onClick={() => {
                  if (!canTeacher) selectAssignmentForSubmission(a);
                }}
              >
                <div style={{ fontWeight: 700 }}>{a.title}</div>
                <div style={{ fontSize: 12, color: "#b5b5c3", marginTop: 4 }}>{a.subject}</div>
                <div style={{ fontSize: 12, color: "#8b8b9a", marginTop: 4 }}>Due: {prettyDate(a.dueDate)}</div>
                {!canTeacher && a.submissionStatus === "graded" && a.submission?.marks !== undefined && (
                  <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid rgba(255,255,255,0.05)" }}>
                    <div style={{ fontSize: 13, color: "#86efac" }}>Marks: {a.submission.marks} / {a.maxMarks}</div>
                    {a.submission.feedback && (
                      <div style={{ fontSize: 12, color: "#b5b5c3", marginTop: 4 }}>
                        Feedback: {a.submission.feedback}
                      </div>
                    )}
                  </div>
                )}
                {!canTeacher && a.submissionStatus === "submitted" && (
                  <div style={{ marginTop: 8, fontSize: 12, color: "#facc15" }}>Submitted – awaiting grading</div>
                )}
                {!canTeacher && a.submissionStatus === "overdue" && (
                  <div style={{ marginTop: 8, fontSize: 12, color: "#f87171" }}>Overdue (not submitted)</div>
                )}
                <div style={{ fontSize: 11, color: "#8b8b9a", marginTop: 4 }}>ID: {a.id}</div>
              </div>
            ))}
            {!assignments.length && !busy && (
              <div style={{ fontSize: 13, color: "#8b8b9a" }}>No assignments found.</div>
            )}
          </div>
        </aside>

        <main style={mainStyle}>
          {error && (
            <div style={{ ...cardStyle, borderColor: "rgba(239,68,68,0.45)", color: "#fca5a5" }}>
              {error}
            </div>
          )}
          {message && (
            <div style={{ ...cardStyle, borderColor: "rgba(34,197,94,0.45)", color: "#86efac" }}>
              {message}
            </div>
          )}

          {tab === "view" && (
            <div>
              <h2 style={{ marginTop: 0 }}>View assignments</h2>
              <div style={cardStyle}>
                <button onClick={refresh} style={buttonStyle} disabled={busy}>
                  {busy ? "Loading..." : "Refresh"}
                </button>
                {!canTeacher && (
                  <div style={{ marginTop: 8, fontSize: 12, color: "#8b8b9a" }}>
                    Click "Refresh" after your teacher has graded your work.
                  </div>
                )}
              </div>
              {!canTeacher && (
                <div style={cardStyle}>
                  <em>Click on any assignment card to submit (if not already submitted).</em>
                </div>
              )}
            </div>
          )}

          {tab === "create" && canTeacher && (
            <form onSubmit={handleCreate}>
              <h2 style={{ marginTop: 0 }}>Create assignment</h2>
              <label>Title
                <input
                  style={inputStyle}
                  value={createForm.title}
                  onChange={(e) => setCreateForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="DBMS Unit 2 Assignment"
                />
              </label>
              <label>Subject
                <input
                  style={inputStyle}
                  value={createForm.subject}
                  onChange={(e) => setCreateForm((p) => ({ ...p, subject: e.target.value }))}
                  placeholder="DBMS"
                />
              </label>
              <label>Description
                <textarea
                  style={{ ...inputStyle, minHeight: 120, resize: "vertical" }}
                  value={createForm.description}
                  onChange={(e) => setCreateForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Write the assignment instructions..."
                />
              </label>
              <label>Due date
                <input
                  style={inputStyle}
                  type="datetime-local"
                  value={createForm.dueDate}
                  onChange={(e) => setCreateForm((p) => ({ ...p, dueDate: e.target.value }))}
                />
              </label>
              <label>Max marks
                <input
                  style={inputStyle}
                  type="number"
                  value={createForm.maxMarks}
                  onChange={(e) => setCreateForm((p) => ({ ...p, maxMarks: e.target.value }))}
                />
              </label>
              <button type="submit" style={buttonStyle} disabled={busy}>
                {busy ? "Creating..." : "Create assignment"}
              </button>
            </form>
          )}

          {tab === "submissions" && canTeacher && (
            <div>
              <h2 style={{ marginTop: 0 }}>Student submissions</h2>
              <div style={cardStyle}>
                <button onClick={loadSubmissions} style={buttonStyle} disabled={busy}>
                  {busy ? "Loading..." : "Refresh submissions"}
                </button>
              </div>
              {submissions.length === 0 && !busy && (
                <div style={cardStyle}>No submissions yet.</div>
              )}
              {submissions.map((sub) => {
                const assignment = assignments.find(a => a.id === sub.assignmentId);
                return (
                  <div key={sub.id} style={{ ...cardStyle, cursor: "pointer" }} onClick={() => selectSubmissionForEvaluation(sub)}>
                    <div style={{ fontWeight: 700 }}>
                      {assignment?.title || sub.assignmentId} – {sub.studentId}
                    </div>
                    <div style={{ fontSize: 12, marginTop: 4 }}>
                      Submitted: {prettyDate(sub.submittedAt)} &nbsp;|&nbsp;
                      Marks: {sub.marks !== null ? sub.marks : "not graded"} &nbsp;|&nbsp;
                      Status: {sub.status}
                    </div>
                    {sub.content && (
                      <div style={{ fontSize: 13, marginTop: 6, color: "#b5b5c3" }}>
                        {sub.content.length > 100 ? sub.content.slice(0, 100) + "…" : sub.content}
                      </div>
                    )}
                    {(sub.fileUrl || sub.fileData) && (
                      <div style={{ marginTop: 6 }}>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); viewFile(sub); }}
                          style={{ ...secondaryButtonStyle, padding: "4px 10px", fontSize: 12 }}
                        >
                          📄 View File ({sub.fileName || "attachment"})
                        </button>
                      </div>
                    )}
                    <div style={{ fontSize: 11, marginTop: 6, color: "#8b8b9a" }}>
                      Click to grade
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === "submit" && !canTeacher && (
            <form onSubmit={handleSubmit}>
              <h2 style={{ marginTop: 0 }}>Submit assignment</h2>
              <label>Assignment ID
                <input
                  style={inputStyle}
                  value={submitForm.assignmentId}
                  onChange={(e) => setSubmitForm((p) => ({ ...p, assignmentId: e.target.value }))}
                  placeholder="Paste assignment ID here or click on an assignment card"
                />
              </label>
              <label>Text answer (optional)
                <textarea
                  style={{ ...inputStyle, minHeight: 180, resize: "vertical" }}
                  value={submitForm.content}
                  onChange={(e) => setSubmitForm((p) => ({ ...p, content: e.target.value }))}
                  placeholder="Write your answer here..."
                />
              </label>
              <label>Or upload file (PDF, image, etc., max 5MB)
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.txt,.md,.doc,.docx"
                  onChange={handleFileChange}
                  style={{ ...inputStyle, padding: 6 }}
                />
              </label>
              {submitForm.fileName && (
                <div style={{ ...cardStyle, padding: 8, marginTop: -8, marginBottom: 12 }}>
                  <div>📎 {submitForm.fileName}</div>
                  <button type="button" onClick={clearFile} style={{ ...secondaryButtonStyle, marginTop: 6, padding: "4px 8px", fontSize: 11 }}>
                    Remove file
                  </button>
                </div>
              )}
              <label>Notes (optional)
                <input
                  style={inputStyle}
                  value={submitForm.notes}
                  onChange={(e) => setSubmitForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Any notes for teacher..."
                />
              </label>
              <button type="submit" style={buttonStyle} disabled={busy}>
                {busy ? "Submitting..." : "Submit assignment"}
              </button>
            </form>
          )}

          {tab === "evaluate" && canTeacher && (
            <form onSubmit={handleEvaluate}>
              <h2 style={{ marginTop: 0 }}>Evaluate submission</h2>
              <label>Submission ID
                <input
                  style={inputStyle}
                  value={evaluateForm.submissionId}
                  onChange={(e) => setEvaluateForm((p) => ({ ...p, submissionId: e.target.value }))}
                  placeholder="Select from Submissions tab or paste ID"
                />
              </label>
              <label>Marks
                <input
                  style={inputStyle}
                  type="number"
                  value={evaluateForm.marks}
                  onChange={(e) => setEvaluateForm((p) => ({ ...p, marks: e.target.value }))}
                />
              </label>
              <label>Feedback
                <textarea
                  style={{ ...inputStyle, minHeight: 140, resize: "vertical" }}
                  value={evaluateForm.feedback}
                  onChange={(e) => setEvaluateForm((p) => ({ ...p, feedback: e.target.value }))}
                  placeholder="Write evaluation feedback..."
                />
              </label>
              <label>Status
                <select
                  style={inputStyle}
                  value={evaluateForm.status}
                  onChange={(e) => setEvaluateForm((p) => ({ ...p, status: e.target.value }))}
                >
                  <option value="graded">graded</option>
                  <option value="needs_revision">needs_revision</option>
                  <option value="incomplete">incomplete</option>
                </select>
              </label>
              <button type="submit" style={buttonStyle} disabled={busy}>
                {busy ? "Saving..." : "Save evaluation"}
              </button>
            </form>
          )}

          {tab === "analytics" && canAdmin && (
            <div>
              <h2 style={{ marginTop: 0 }}>Assignment analytics</h2>
              <button onClick={handleAnalytics} style={buttonStyle} disabled={busy}>
                {busy ? "Loading..." : "Load analytics"}
              </button>
              {analytics && (
                <div style={{ marginTop: 16, display: "grid", gap: 12 }}>
                  <div style={cardStyle}>
                    <div style={{ fontWeight: 700 }}>Totals</div>
                    <div style={{ marginTop: 8 }}>Assignments: {analytics.totals?.assignments ?? 0}</div>
                    <div>Submissions: {analytics.totals?.submissions ?? 0}</div>
                    <div>Graded: {analytics.totals?.graded ?? 0}</div>
                    <div>Overdue: {analytics.totals?.overdue ?? 0}</div>
                  </div>
                  <div style={cardStyle}>
                    <div style={{ fontWeight: 700 }}>Averages</div>
                    <div style={{ marginTop: 8 }}>Marks: {analytics.averages?.marks ?? 0}</div>
                    <div>Completion Rate: {analytics.averages?.completionRate ?? 0}%</div>
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}