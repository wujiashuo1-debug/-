import "server-only";
import { batches, candidates, candidate, insertCandidate, saveCandidate, transaction, log } from "@/lib/recruitment/repository";
import { BusinessError } from "@/lib/recruitment/http";
import { today } from "@/lib/dates";
import { intakeDb, attachments, claimFiles } from "./storage";
import { buildCandidate, validateFields, legacyFields } from "./fields";
import type { User } from "@/types/auth";
import type { Candidate } from "@/types/domain";
export function intakeContext(user: User) {
  const db = intakeDb();
  const availableBatches = batches();
  return { user: { role: user.role, name: user.name, email: user.email }, batches: availableBatches,
    applications: candidates(user.role === "student" ? user.id : undefined).map(record => ({ id: record.id, name: record.name, batchId: record.recruitmentBatchId || availableBatches.find(batch => batch.name === record.recruitmentBatch)?.id, batch: record.recruitmentBatch })),
    drafts: db.prepare("SELECT id,expiresAt FROM application_drafts WHERE userId=? AND candidateId IS NULL AND expiresAt>? ORDER BY expiresAt DESC LIMIT 10").all(user.id, Date.now()).map(row => ({ id: row.id, expiresAt: row.expiresAt })),
  };
}
export function readDraft(user: User, id: string) {
  const row = intakeDb().prepare("SELECT * FROM application_drafts WHERE id=? AND userId=? AND expiresAt>?").get(id, user.id, Date.now());
  if (!row || row.candidateId) throw new BusinessError("草稿不存在、已提交或已过期。", 404);
  const file = intakeDb().prepare("SELECT id,name,size,mediaType,createdAt FROM application_files WHERE id=?").get(row.fileId);
  return { draftId: id, ...JSON.parse(String(row.payload)), file };
}
export function applicationDetails(user: User, id: string) {
  const record = candidate(id);
  if (user.role !== "admin" && record.userId !== user.id) throw new BusinessError("无权查看这份报名。", 403);
  return { id: record.id, batchId: record.recruitmentBatchId || batches().find(batch => batch.name === record.recruitmentBatch)?.id, fields: legacyFields(record), source: record.source, attachments: attachments(id), text: record.parsedText, confirmedAt: record.confirmedAt || record.createdAt };
}
export function confirmApplication(user: User, body: Record<string, unknown>) {
  intakeDb();
  return transaction(() => {
    const token = body.submissionKey;
    if (typeof token !== "string" || !/^[\w-]{16,100}$/.test(token)) throw new BusinessError("提交标识无效，请刷新后重试。");
    const previous = intakeDb().prepare("SELECT candidateId FROM application_submissions WHERE userId=? AND token=?").get(user.id, token);
    if (previous) return { id: previous.candidateId, existing: true };
    const batch = batches().find(item => item.id === body.batchId);
    if (!batch) throw new BusinessError("请选择招新批次。没有批次时请先由管理员创建。");
    const draft = typeof body.draftId === "string" ? intakeDb().prepare("SELECT * FROM application_drafts WHERE id=? AND userId=? AND expiresAt>?").get(body.draftId, user.id, Date.now()) : undefined;
    if (body.draftId && !draft) throw new BusinessError("上传草稿已过期或不属于当前账号，请重新上传。", 403);
    if (draft?.candidateId) return { id: draft.candidateId, existing: true };
    const extras = body.fileIds ?? [];
    if (!Array.isArray(extras) || extras.some(id => typeof id !== "string")) throw new BusinessError("附件列表格式不正确。");
    const fileIds = [...new Set([...(draft ? [String(draft.fileId)] : []), ...extras])] as string[];
    let existing: Candidate | undefined;
    if (typeof body.targetId === "string" && body.targetId) {
      existing = candidate(body.targetId);
      if (user.role !== "admin" && existing.userId !== user.id) throw new BusinessError("无权补充这份报名。", 403);
      if (existing.recruitmentBatch !== batch.name) throw new BusinessError("附件与报名批次不一致。");
    } else if (user.role === "student") existing = candidates(user.id).find(record => record.recruitmentBatchId === batch.id || record.recruitmentBatch === batch.name);
    if (existing) {
      if (!fileIds.length) throw new BusinessError("你已提交本批次报名，可以补充附件，无需重复创建。", 409);
      claimFiles(user, existing.id, fileIds);
      const original = attachments(existing.id).find(file => file.name.toLowerCase().endsWith(".docx"));
      saveCandidate({ ...existing, originalFile: existing.originalFile || (original ? { name: original.name, size: original.size, type: original.mediaType, storageKey: original.id } : null) }, existing.revision || 0);
      if (draft) intakeDb().prepare("UPDATE application_drafts SET candidateId=? WHERE id=?").run(existing.id, draft.id);
      intakeDb().prepare("INSERT INTO application_submissions VALUES(?,?,?)").run(user.id, token, existing.id);
      log(existing.id, `${existing.name} · 补充报名附件（原报名内容保持）`, user.name);
      return { id: existing.id, existing: true };
    }
    if (user.role === "student" && (batch.startsAt > today() || batch.endsAt < today())) throw new BusinessError("当前批次尚未开放或已结束报名。");
    const fields = validateFields(body.fields);
    const duplicate = candidates().find(record => record.recruitmentBatch === batch.name && record.studentId && record.studentId === fields.studentId);
    if (duplicate) throw new BusinessError(user.role === "admin" ? "本批次已有相同学号的报名。请在候选人库核对后，进入原档案补充附件，不会自动合并或绑定账号。" : "本批次已存在该学号的报名，请联系管理员核对，不会重复创建。", 409);
    const source = user.role === "student" ? (draft ? "student_docx_upload" : "student_web_form") : (draft ? "admin_docx_upload" : "admin_manual");
    const record = buildCandidate(fields, batch, user, source);
    if (draft) record.parsedText = JSON.parse(String(draft.payload)).text;
    insertCandidate(record); claimFiles(user, record.id, fileIds);
    const original = attachments(record.id).find(file => file.name.toLowerCase().endsWith(".docx"));
    if (original) saveCandidate({ ...record, originalFile: { name: original.name, size: original.size, type: original.mediaType, storageKey: original.id } }, record.revision || 0);
    if (draft) intakeDb().prepare("UPDATE application_drafts SET candidateId=? WHERE id=?").run(record.id, draft.id);
    intakeDb().prepare("INSERT INTO application_submissions VALUES(?,?,?)").run(user.id, token, record.id);
    log(record.id, `${record.name} · 确认提交报名资料`, user.name);
    return { id: record.id, existing: false };
  });
}
