/**
 * Shared assignment storage layer.
 * Uses Supabase when available, otherwise localStorage fallback.
 */

import * as supabaseSync from "../../lib/supabaseSync.js";
import { supabase } from "../../lib/supabaseClient.js";

const LS_ASSIGNMENTS = "mcp_assignment_assignments_v1";
const LS_SUBMISSIONS = "mcp_assignment_submissions_v1";

function nowIso() {
  return new Date().toISOString();
}

function makeId(prefix = "id") {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}-${Date.now()}`;
}

function safeJsonParse(text, fallback) {
  try {
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function readLocal(key) {
  if (typeof window === "undefined" || !window.localStorage) return [];
  return safeJsonParse(window.localStorage.getItem(key) || "[]", []);
}

function writeLocal(key, value) {
  if (typeof window === "undefined" || !window.localStorage) return;
  window.localStorage.setItem(key, JSON.stringify(value));
}

function resolveClient() {
  return (
    supabaseSync.getSupabaseClient?.() ||
    supabaseSync.supabase ||
    supabaseSync.client ||
    supabase ||
    null
  );
}

function isConfigured() {
  const configured = supabaseSync.isSupabaseConfigured?.();
  if (typeof configured === "boolean") return configured;
  return Boolean(resolveClient());
}

// Helper: convert base64 to Blob
function base64ToBlob(base64, mimeType) {
  const byteString = atob(base64.split(",")[1]);
  const ab = new ArrayBuffer(byteString.length);
  const ia = new Uint8Array(ab);
  for (let i = 0; i < byteString.length; i++) ia[i] = byteString.charCodeAt(i);
  return new Blob([ab], { type: mimeType });
}

// Helper: upload file to Supabase Storage, return file PATH
async function uploadSubmissionFile(studentId, fileName, base64Data, fileType) {
  const fileBlob = base64ToBlob(base64Data, fileType);
  const timestamp = Date.now();
  const safeFileName = fileName.replace(/[^a-zA-Z0-9.-]/g, "_");
  const filePath = `${studentId}/${timestamp}_${safeFileName}`;
  const { error: uploadError } = await supabase.storage
    .from("assignment-submissions")
    .upload(filePath, fileBlob, { contentType: fileType });
  if (uploadError) throw uploadError;
  return filePath;
}

// Validate UUID format (to prevent "anonymous" from reaching Supabase)
function isValidUUID(uuid) {
  if (!uuid) return false;
  const regex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return regex.test(uuid);
}

function normalizeAssignment(row, submission = null, context = {}) {
  const dueDate = row.due_date || row.dueDate || row.deadline || null;
  const isOverdue = dueDate ? new Date(dueDate).getTime() < Date.now() : false;
  let submissionStatus = "pending";
  if (submission) {
    if (submission.status === "graded" || submission.marks !== null) submissionStatus = "graded";
    else if (submission.status === "submitted") submissionStatus = "submitted";
    else if (isOverdue) submissionStatus = "overdue";
  } else if (isOverdue) submissionStatus = "overdue";
  return {
    id: row.id,
    title: row.title,
    subject: row.subject,
    description: row.description,
    dueDate,
    deadline: dueDate,
    maxMarks: row.max_marks ?? row.maxMarks ?? 100,
    assigneeType: row.assignee_type ?? row.assigneeType ?? "all",
    assigneeIds: row.assignee_ids ?? row.assigneeIds ?? [],
    attachments: row.attachments ?? [],
    status: row.status ?? "active",
    createdBy: row.created_by ?? row.createdBy ?? null,
    createdAt: row.created_at ?? row.createdAt ?? nowIso(),
    updatedAt: row.updated_at ?? row.updatedAt ?? nowIso(),
    submissionStatus,
    submission,
    isOverdue,
    canSubmit: context.role === "student" && submissionStatus !== "graded" && row.status !== "archived",
  };
}

function normalizeSubmission(row) {
  return {
    id: row.id,
    assignmentId: row.assignment_id ?? row.assignmentId,
    studentId: row.student_id ?? row.studentId,
    content: row.content,
    contentType: row.content_type ?? row.contentType ?? "text",
    fileName: row.file_name ?? row.fileName ?? null,
    fileData: row.file_data ?? row.fileData ?? null,
    fileType: row.file_type ?? row.fileType ?? null,
    fileUrl: row.file_url ?? row.fileUrl ?? null,
    notes: row.notes ?? "",
    status: row.status ?? "submitted",
    marks: row.marks ?? null,
    feedback: row.feedback ?? "",
    evaluatedBy: row.evaluated_by ?? row.evaluatedBy ?? null,
    submittedAt: row.submitted_at ?? row.submittedAt ?? nowIso(),
    evaluatedAt: row.evaluated_at ?? row.evaluatedAt ?? null,
    isLate: Boolean(row.is_late ?? row.isLate ?? false),
  };
}

function seedLocalAssignments() {
  const existing = readLocal(LS_ASSIGNMENTS);
  if (existing.length) return existing;
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const nextMonth = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const demo = [
    {
      id: "assign-demo-001",
      title: "Introduction to Databases",
      subject: "DBMS",
      description: "Read Unit 1 and answer the short questions provided.",
      due_date: tomorrow.toISOString(),
      max_marks: 100,
      assignee_type: "all",
      assignee_ids: [],
      attachments: [],
      status: "active",
      created_by: "teacher-demo-001",
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    },
    {
      id: "assign-demo-002",
      title: "Object Oriented Programming Exercise",
      subject: "Java",
      description: "Submit a simple class diagram and code examples.",
      due_date: nextWeek.toISOString(),
      max_marks: 50,
      assignee_type: "all",
      assignee_ids: [],
      attachments: [],
      status: "active",
      created_by: "teacher-demo-001",
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    },
    {
      id: "assign-demo-003",
      title: "Mini Project Plan",
      subject: "Project",
      description: "Write a 1-page plan for your semester mini project.",
      due_date: nextMonth.toISOString(),
      max_marks: 20,
      assignee_type: "all",
      assignee_ids: [],
      attachments: [],
      status: "draft",
      created_by: "teacher-demo-002",
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    },
  ];
  writeLocal(LS_ASSIGNMENTS, demo);
  return demo;
}

function readAssignmentsLocal() {
  return seedLocalAssignments();
}

function readSubmissionsLocal() {
  return readLocal(LS_SUBMISSIONS);
}

function writeAssignmentsLocal(items) {
  writeLocal(LS_ASSIGNMENTS, items);
}

function writeSubmissionsLocal(items) {
  writeLocal(LS_SUBMISSIONS, items);
}

// ---------- Supabase helpers with UUID validation ----------
async function loadAssignmentsFromSupabase() {
  const client = resolveClient();
  if (!client?.from) return [];
  const { data, error } = await client
    .from("assignments")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

async function loadSubmissionsFromSupabase(studentId = null) {
  const client = resolveClient();
  if (!client?.from) return [];
  // If studentId is not a valid UUID, return empty (e.g., "anonymous")
  if (studentId && !isValidUUID(studentId)) return [];
  let query = client.from("submissions").select("*").order("submitted_at", { ascending: false });
  if (studentId) query = query.eq("student_id", studentId);
  const { data, error } = await query;
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

async function upsertSubmissionSupabase(row) {
  const client = resolveClient();
  if (!client?.from) throw new Error("Supabase client not available");
  const { data, error } = await client
    .from("submissions")
    .upsert(row, { onConflict: "assignment_id,student_id" })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

// ---------- Exported functions ----------

export async function listAssignments({ filters = {}, context = {} } = {}) {
  const { status = "all", subject = "", limit = 50 } = filters;
  const studentId = context.userId || (context.role === "student" ? "anonymous" : null);
  
  // If role is student and we have a valid user ID, filter assignments to "all" or those explicitly assigned.
  // For anonymous, we still show all (demo) but will be filtered out only by the store.
  
  // Decide whether to use Supabase: only if configured AND studentId is a valid UUID (not "anonymous")
  const useSupabase = isConfigured() && (studentId === null || isValidUUID(studentId));
  
  if (useSupabase) {
    const [assignments, submissions] = await Promise.all([
      loadAssignmentsFromSupabase(),
      context.role === "student" && studentId
        ? loadSubmissionsFromSupabase(studentId)
        : loadSubmissionsFromSupabase(),
    ]);
    
    const submissionMap = new Map();
    const submissionList = Array.isArray(submissions) ? submissions : [];
    for (const s of submissionList) {
      const key = `${s.assignment_id || s.assignmentId}:${s.student_id || s.studentId}`;
      submissionMap.set(key, s);
    }
    
    let filteredAssignments = assignments;
    // If student, filter assignments that are assigned to them (assignee_type='all' or assignee_ids includes studentId)
    if (context.role === "student" && studentId) {
      filteredAssignments = filteredAssignments.filter(a => 
        a.assignee_type === "all" || (a.assignee_ids && a.assignee_ids.includes(studentId))
      );
    }
    
    const normalized = filteredAssignments
      .map((a) => {
        const submission =
          context.role === "student" && studentId
            ? submissionMap.get(`${a.id}:${studentId}`) || null
            : null;
        return normalizeAssignment(a, submission, context);
      })
      .filter((a) => {
        if (subject && !String(a.subject || "").toLowerCase().includes(String(subject).toLowerCase())) return false;
        if (status === "all") return true;
        if (status === "overdue") return a.isOverdue && a.submissionStatus === "pending";
        return String(a.submissionStatus).toLowerCase() === String(status).toLowerCase();
      })
      .slice(0, limit);
    return { assignments: normalized, count: normalized.length, source: "supabase" };
  }
  
  // Fallback to localStorage (anonymous or local mode)
  let assignments = readAssignmentsLocal();
  const submissions = readSubmissionsLocal();
  const submissionMap = new Map();
  for (const s of submissions) {
    submissionMap.set(`${s.assignmentId}:${s.studentId}`, s);
  }
  
  // If student role, filter by assignee_type "all" or assignee_ids includes studentId (only if studentId is not anonymous)
  if (context.role === "student" && studentId && studentId !== "anonymous") {
    assignments = assignments.filter(a => 
      a.assignee_type === "all" || (a.assignee_ids && a.assignee_ids.includes(studentId))
    );
  }
  
  const normalized = assignments
    .map((a) => {
      const submission =
        context.role === "student" && studentId
          ? submissionMap.get(`${a.id}:${studentId}`) || null
          : null;
      return normalizeAssignment(a, submission, context);
    })
    .filter((a) => {
      if (subject && !String(a.subject || "").toLowerCase().includes(String(subject).toLowerCase())) return false;
      if (status === "all") return true;
      if (status === "overdue") return a.isOverdue && a.submissionStatus === "pending";
      return String(a.submissionStatus).toLowerCase() === String(status).toLowerCase();
    })
    .slice(0, limit);
  return { assignments: normalized, count: normalized.length, source: "localStorage" };
}

export async function createAssignment(input, context = {}) {
  const row = {
    title: input.title,
    subject: input.subject,
    description: input.description,
    due_date: input.dueDate,
    max_marks: input.maxMarks ?? 100,
    assignee_type: input.assigneeType ?? "all",
    assignee_ids: input.assigneeIds ?? [],
    attachments: input.attachments ?? [],
    status: input.status ?? "active",
    created_by: context.userId || null,
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  if (isConfigured()) {
    const client = resolveClient();
    const { data, error } = await client.from("assignments").insert(row).select("*").single();
    if (error) throw error;
    return normalizeAssignment(data, null, context);
  }
  const items = readAssignmentsLocal();
  const created = { id: makeId("assign"), ...row };
  items.unshift(created);
  writeAssignmentsLocal(items);
  return normalizeAssignment(created, null, context);
}

export async function submitAssignment(input, context = {}) {
  const assignmentId = input.assignmentId;
  const studentId = context.userId || input.studentId || "anonymous";
  const submittedAt = nowIso();

  let assignment = null;
  if (isConfigured() && isValidUUID(studentId)) {
    const client = resolveClient();
    const { data, error } = await client
      .from("assignments")
      .select("*")
      .eq("id", assignmentId)
      .maybeSingle();
    if (error) throw error;
    assignment = data || null;
  } else {
    assignment = readAssignmentsLocal().find((a) => a.id === assignmentId) || null;
  }
  if (!assignment) throw new Error(`Assignment "${assignmentId}" was not found.`);

  const dueDate = assignment.due_date || assignment.dueDate || assignment.deadline || null;
  const isLate = dueDate ? new Date(dueDate).getTime() < Date.now() : false;

  let fileUrl = null;
  let finalContent = input.content || "";
  let contentType = input.contentType || "text";

  if (input.fileData && input.fileName && studentId !== "anonymous" && isConfigured() && isValidUUID(studentId)) {
    try {
      const filePath = await uploadSubmissionFile(studentId, input.fileName, input.fileData, input.fileType);
      fileUrl = filePath;
      finalContent = "";
      contentType = "file";
    } catch (err) {
      console.error("File upload failed:", err);
      throw new Error("File upload failed: " + err.message);
    }
  } else if (input.fileData && input.fileName) {
    finalContent = input.fileData;
    contentType = "file_base64";
  }

  const row = {
    assignment_id: assignmentId,
    student_id: studentId,
    content: finalContent,
    content_type: contentType,
    file_name: input.fileName || null,
    file_url: fileUrl,
    notes: input.notes ?? "",
    status: "submitted",
    marks: null,
    feedback: "",
    evaluated_by: null,
    submitted_at: submittedAt,
    evaluated_at: null,
    is_late: isLate,
  };

  if (isConfigured() && isValidUUID(studentId)) {
    const data = await upsertSubmissionSupabase(row);
    return normalizeSubmission(data);
  }

  // localStorage path
  const submissions = readSubmissionsLocal();
  const index = submissions.findIndex(s => s.assignmentId === assignmentId && s.studentId === studentId);
  const normalized = normalizeSubmission({
    id: index >= 0 ? submissions[index].id : makeId("sub"),
    assignmentId,
    studentId,
    content: row.content,
    contentType: row.content_type,
    fileName: row.file_name,
    fileData: row.content_type === "file_base64" ? row.content : null,
    fileUrl: row.file_url,
    notes: row.notes,
    status: row.status,
    submittedAt,
    isLate,
  });
  if (index >= 0) submissions[index] = normalized;
  else submissions.unshift(normalized);
  writeSubmissionsLocal(submissions);
  return normalized;
}

export async function evaluateAssignment(input, context = {}) {
  const submissionId = input.submissionId;
  if (isConfigured()) {
    const client = resolveClient();
    const payload = {
      marks: input.marks,
      feedback: input.feedback,
      status: input.status ?? "graded",
      evaluated_by: context.userId || null,
      evaluated_at: nowIso(),
    };
    const { data, error } = await client
      .from("submissions")
      .update(payload)
      .eq("id", submissionId)
      .select("*")
      .single();
    if (error) throw error;
    return normalizeSubmission(data);
  }
  const submissions = readSubmissionsLocal();
  const idx = submissions.findIndex(s => s.id === submissionId);
  if (idx === -1) throw new Error(`Submission "${submissionId}" not found.`);
  const updated = {
    ...submissions[idx],
    marks: input.marks,
    feedback: input.feedback,
    status: input.status ?? "graded",
    evaluatedBy: context.userId || null,
    evaluatedAt: nowIso(),
  };
  submissions[idx] = updated;
  writeSubmissionsLocal(submissions);
  return normalizeSubmission(updated);
}

export async function assignmentAnalytics({ context = {}, filters = {} } = {}) {
  const data = await listAssignments({ filters, context });
  const assignments = data.assignments || [];
  let submissions = [];
  if (isConfigured()) {
    submissions = await loadSubmissionsFromSupabase(context.role === "student" ? context.userId : null);
  } else {
    submissions = readSubmissionsLocal();
  }
  const submitted = submissions.filter(Boolean);
  const graded = submitted.filter(s => s.status === "graded");
  const marks = graded.map(s => Number(s.marks)).filter(n => Number.isFinite(n));
  const overdue = assignments.filter(a => a.isOverdue && a.submissionStatus === "pending").length;
  const completionRate = assignments.length === 0 ? 0 : Math.round((submitted.length / assignments.length) * 100);
  return {
    totals: { assignments: assignments.length, submissions: submitted.length, graded: graded.length, overdue },
    averages: { marks: marks.length ? Math.round(marks.reduce((a, b) => a + b, 0) / marks.length) : 0, completionRate },
    source: isConfigured() ? "supabase" : "localStorage",
  };
}

export async function getSubmissions({ assignmentId = null, studentId = null, context = {} } = {}) {
  // If studentId is "anonymous", use localStorage directly
  if (studentId === "anonymous") {
    let submissions = readSubmissionsLocal();
    if (assignmentId) submissions = submissions.filter(s => s.assignmentId === assignmentId);
    if (studentId) submissions = submissions.filter(s => s.studentId === studentId);
    return submissions.sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));
  }
  if (isConfigured()) {
    const client = resolveClient();
    let query = client.from("submissions").select("*");
    if (assignmentId) query = query.eq("assignment_id", assignmentId);
    if (studentId && isValidUUID(studentId)) query = query.eq("student_id", studentId);
    const { data, error } = await query.order("submitted_at", { ascending: false });
    if (error) throw error;
    return (data || []).map(normalizeSubmission);
  }
  let submissions = readSubmissionsLocal();
  if (assignmentId) submissions = submissions.filter(s => s.assignmentId === assignmentId);
  if (studentId) submissions = submissions.filter(s => s.studentId === studentId);
  return submissions.sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));
}

export async function getSubmissionsForAssignment(assignmentId, context = {}) {
  return getSubmissions({ assignmentId, context });
}

export function getAssignmentStatus(assignmentId, studentId, context = {}) {
  const assignments = readAssignmentsLocal();
  const submissions = readSubmissionsLocal();
  const assignment = assignments.find(a => a.id === assignmentId);
  if (!assignment) return null;
  const submission = submissions.find(s => s.assignmentId === assignmentId && s.studentId === studentId);
  return normalizeAssignment(assignment, submission, context);
}