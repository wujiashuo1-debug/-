import "server-only";
import { mkdir, writeFile, unlink, readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";
import { businessDb, candidate } from "@/lib/recruitment/repository";
import { BusinessError } from "@/lib/recruitment/http";
import { currentUser } from "@/lib/auth/session";
import { parseDocx } from "@/lib/documents/parse-docx";
import type { User } from "@/types/auth";
import type { ApplicationAttachment } from "@/lib/application-fields";
let initialized = false;
export function intakeDb() {
  const db = businessDb();
  if (initialized) return db;
  db.exec(`CREATE TABLE IF NOT EXISTS application_files(id TEXT PRIMARY KEY,userId TEXT NOT NULL,candidateId TEXT REFERENCES recruitment_candidates(id),name TEXT NOT NULL,mediaType TEXT NOT NULL,size INTEGER NOT NULL,sha256 TEXT NOT NULL,createdAt TEXT NOT NULL,expiresAt INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS application_drafts(id TEXT PRIMARY KEY,userId TEXT NOT NULL,fileId TEXT NOT NULL REFERENCES application_files(id),payload TEXT NOT NULL,expiresAt INTEGER NOT NULL,candidateId TEXT);
CREATE TABLE IF NOT EXISTS application_submissions(userId TEXT NOT NULL,token TEXT NOT NULL,candidateId TEXT NOT NULL REFERENCES recruitment_candidates(id),PRIMARY KEY(userId,token));`);
  db.exec("CREATE INDEX IF NOT EXISTS application_files_candidate ON application_files(candidateId,sha256); CREATE INDEX IF NOT EXISTS application_files_expiry ON application_files(expiresAt) WHERE candidateId IS NULL; CREATE INDEX IF NOT EXISTS application_drafts_owner ON application_drafts(userId,expiresAt); CREATE INDEX IF NOT EXISTS application_drafts_file ON application_drafts(fileId);");
  initialized = true;
  return db;
}
const storageRoot = () => resolve(/* turbopackIgnore: true */ process.env.APPLICATION_UPLOAD_DIR || ".local/uploads");
export function filePath(id: string) { if (!/^[a-f\d-]{36}$/.test(id)) throw new BusinessError("附件不存在。", 404); return join(storageRoot(), id); }
export interface StoredFile extends ApplicationAttachment { userId: string; candidateId: string | null; expiresAt: number; sha256: string; }
export function fileRecord(id: string): StoredFile {
  const row = intakeDb().prepare("SELECT * FROM application_files WHERE id=?").get(id);
  if (!row) throw new BusinessError("附件不存在或已过期。", 404);
  return row as unknown as StoredFile;
}
export function attachments(candidateId: string): ApplicationAttachment[] {
  return intakeDb().prepare("SELECT id,name,size,mediaType,createdAt FROM application_files WHERE candidateId=? ORDER BY createdAt").all(candidateId) as unknown as ApplicationAttachment[];
}
export function claimFiles(user: User, candidateId: string, ids: string[]) {
  if (new Set(ids).size !== ids.length || ids.length > 10) throw new BusinessError("附件列表无效。");
  if (attachments(candidateId).length + ids.filter(id => fileRecord(id).candidateId !== candidateId).length > 10) throw new BusinessError("每份报名最多保留 10 个附件。");
  for (const id of ids) {
    const file = fileRecord(id);
    if (file.userId !== user.id || (file.candidateId && file.candidateId !== candidateId) || (!file.candidateId && file.expiresAt < Date.now())) throw new BusinessError("无权关联此附件或附件已过期。", 403);
    const same = intakeDb().prepare("SELECT id FROM application_files WHERE candidateId=? AND sha256=?").get(candidateId, file.sha256);
    if (same) continue;
    intakeDb().prepare("UPDATE application_files SET candidateId=?,expiresAt=0 WHERE id=? AND userId=?").run(candidateId, id, user.id);
  }
}
async function cleanupExpired() {
  const db = intakeDb();
  for (const row of db.prepare("SELECT id FROM application_files WHERE candidateId IS NULL AND expiresAt<? LIMIT 50").all(Date.now())) {
    await unlink(filePath(String(row.id))).catch(() => {});
    db.prepare("DELETE FROM application_drafts WHERE fileId=?").run(row.id);
    db.prepare("DELETE FROM application_files WHERE id=? AND candidateId IS NULL").run(row.id);
  }
}
async function limitedForm(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new BusinessError("请选择文件。");
  const chunks: Uint8Array[] = []; let length = 0;
  while (true) { const result = await reader.read(); if (result.done) break; length += result.value.length; if (length > 11 * 1024 * 1024) { await reader.cancel(); throw new BusinessError("文件不能超过 10 MB。", 413); } chunks.push(result.value); }
  try { return await new Response(Buffer.concat(chunks), { headers: { "Content-Type": request.headers.get("content-type") || "" } }).formData(); }
  catch { throw new BusinessError("上传格式不正确。"); }
}
function fileType(name: string, bytes: Uint8Array) {
  const hex = Buffer.from(bytes.subarray(0, 12)).toString("hex");
  if (/\.docx$/i.test(name) && hex.startsWith("504b0304")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (/\.pdf$/i.test(name) && hex.startsWith("255044462d")) return "application/pdf";
  if (/\.png$/i.test(name) && hex.startsWith("89504e470d0a1a0a")) return "image/png";
  if (/\.jpe?g$/i.test(name) && hex.startsWith("ffd8ff")) return "image/jpeg";
  throw new BusinessError("仅支持 DOCX、PDF、PNG 或 JPG 文件，文件内容必须与扩展名一致。");
}
export async function uploadDocument(request: Request) {
  try {
    const user = await currentUser(); if (!user) throw new BusinessError("请先登录。", 401);
    if (request.headers.get("origin") !== (process.env.APP_ORIGIN || new URL(request.url).origin) || request.headers.get("sec-fetch-site") === "cross-site") throw new BusinessError("请求来源无效。", 403);
    await cleanupExpired();
    const count = intakeDb().prepare("SELECT COUNT(*) count FROM application_files WHERE userId=? AND createdAt>?").get(user.id, new Date(Date.now() - 3600000).toISOString());
    if (Number(count?.count) >= 30) throw new BusinessError("本小时上传次数较多，请稍后重试。", 429);
    const form = await limitedForm(request); const file = form.get("file"); const parse = form.get("purpose") !== "attachment";
    if (!(file instanceof File) || !file.size || file.size > 10 * 1024 * 1024 || form.getAll("file").length !== 1) throw new BusinessError("请选择一份非空文件，最大 10 MB。");
    const bytes = new Uint8Array(await file.arrayBuffer()); const name = file.name.split(/[\\/]/).at(-1)!.replace(/[\r\n\x00-\x1f]/g, "").slice(0, 180);
    const mediaType = fileType(name, bytes);
    if (parse && !name.toLowerCase().endsWith(".docx")) throw new BusinessError("自动识别报名表只支持 .docx。");
    let parsed: ReturnType<typeof parseDocx> | undefined;
    if (parse) { try { parsed = parseDocx(bytes); } catch (error) { throw new BusinessError(error instanceof Error ? error.message : "文档解析失败。"); } }
    const id = crypto.randomUUID(); const createdAt = new Date().toISOString(); const expiresAt = Date.now() + 24 * 3600000;
    await mkdir(storageRoot(), { recursive: true, mode: 0o700 }); await writeFile(filePath(id), bytes, { flag: "wx", mode: 0o600 });
    try {
      intakeDb().prepare("INSERT INTO application_files VALUES(?,?,NULL,?,?,?,?,?,?)").run(id, user.id, name, mediaType, bytes.length, createHash("sha256").update(bytes).digest("hex"), createdAt, expiresAt);
      if (parse && parsed) intakeDb().prepare("INSERT INTO application_drafts VALUES(?,?,?,?,?,NULL)").run(id, user.id, id, JSON.stringify(parsed), expiresAt);
    } catch { await unlink(filePath(id)).catch(() => {}); throw new BusinessError("文件保存失败，请重试。", 500); }
    return Response.json({ file: { id, name, mediaType, size: bytes.length, createdAt }, ...(parse ? { draftId: id, ...parsed } : {}) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return Response.json({ error: error instanceof BusinessError ? error.message : "上传失败，请重新选择文件。" }, { status: error instanceof BusinessError ? error.status : 500 }); }
}
export async function downloadDocument(request: Request, id: string) {
  try {
    const user = await currentUser(); if (!user) throw new BusinessError("请先登录。", 401);
    const file = fileRecord(id);
    if (file.candidateId) { const owner = candidate(file.candidateId); if (user.role !== "admin" && owner.userId !== user.id) throw new BusinessError("无权下载此附件。", 403); }
    else if (file.userId !== user.id || file.expiresAt < Date.now()) throw new BusinessError("无权下载此附件或草稿已过期。", 403);
    const bytes = await readFile(/* turbopackIgnore: true */ filePath(id));
    return new Response(bytes, { headers: { "Content-Type": file.mediaType, "Content-Disposition": `attachment; filename="application-file"; filename*=UTF-8''${encodeURIComponent(file.name)}`, "Content-Length": String(bytes.length), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) { return Response.json({ error: error instanceof BusinessError ? error.message : "文件暂时无法读取。" }, { status: error instanceof BusinessError ? error.status : 404 }); }
}
