import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { hashPassword } from "@/lib/auth/password";
import { businessDb, transaction, candidate, saveCandidate, log } from "@/lib/recruitment/repository";
import { BusinessError } from "@/lib/recruitment/http";
import type { Candidate } from "@/types/domain";
import type { User } from "@/types/auth";
import type { AccountAudit, AccountRow, AccountProvisionResult } from "@/types/accounts";

const normalize = (email: string) => email.trim().toLowerCase();
const validEmail = (email: string) => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
type RecordRow = { id: string; ownerId: string | null; batch: string; batchId: string | null; revision: number; payload: string };
type RecordEntry = RecordRow & { candidate: Candidate; email: string };
function records(): RecordEntry[] {
  return (businessDb().prepare("SELECT id,ownerId,batch,batchId,revision,payload FROM recruitment_candidates ORDER BY rowid DESC").all() as unknown as RecordRow[])
    .map(row => { const c = JSON.parse(row.payload) as Candidate; return { ...row, candidate: c, email: normalize(c.email || c.applicationData?.email || "") }; })
    .filter(row => !row.candidate.isDemo);
}
export function accountAudit(): AccountAudit {
  const db = businessDb();
  const entries = records();
  const users = db.prepare("SELECT id,name,email,role,createdAt,updatedAt FROM users").all() as unknown as User[];
  const credentials = new Set(db.prepare("SELECT userId FROM credentials").all().map(row => String(row.userId)));
  const rows: AccountRow[] = entries.map(entry => {
    const { candidate: c, email } = entry;
    const row: AccountRow = { id: c.id, name: c.name, batch: entry.batch, email, loginEmail: "", accountName: "", action: "blocked", reason: "", revision: entry.revision, version: "", canEditEmail: !entry.ownerId && !c.userId };
    const owner = users.find(user => user.id === entry.ownerId);
    const matches = users.filter(user => normalize(user.email) === email);
    const related = entries.filter(other => other.email === email);
    if ((entry.ownerId || undefined) !== (c.userId || undefined)) row.reason = "报名归属记录不一致，需核对原数据，未自动修改。";
    else if (entry.ownerId) {
      if (!owner || owner.role !== "student" || !credentials.has(owner.id)) row.reason = "已绑定账号不存在、不是学生或缺少登录凭据，请核对。";
      else { row.action = "linked"; row.loginEmail = owner.email; row.accountName = owner.name; row.reason = email && email !== normalize(owner.email) ? "已绑定，联系邮箱与登录邮箱不同，保留原绑定。" : "账号与报名已关联，保留原密码。"; }
    } else if (!validEmail(email)) row.reason = email ? "邮箱格式无效，请更正后重新检查。" : "缺少邮箱，请补充本人邮箱。";
    else if (!c.name.trim() || c.name.trim().length > 60) row.reason = "姓名为空或超过 60 字，请先核对报名资料。";
    else if (c.email && c.applicationData?.email && normalize(c.email) !== normalize(c.applicationData.email)) row.reason = "报名中的两处邮箱不一致，请更正邮箱后重新检查。";
    else if (new Set(related.map(other => other.candidate.name.replace(/\s/g, "")).filter(Boolean)).size > 1 || new Set(related.map(other => (other.candidate.studentId || "").trim()).filter(Boolean)).size > 1) row.reason = "同一邮箱对应不同姓名或学号，不能自动判断为同一个人。";
    else if (related.some(other => other.id !== entry.id && (other.batch === entry.batch || (other.batchId && other.batchId === entry.batchId)))) row.reason = "同一邮箱在本批次存在多份报名，请先核对重复档案。";
    else if (matches.length > 1) row.reason = "邮箱大小写归一后对应多个账号，请先核对。";
    else if (matches[0]?.role === "admin") row.reason = "此邮箱属于管理员，不能绑定为学生。";
    else if (matches[0] && !credentials.has(matches[0].id)) row.reason = "已有账号缺少登录凭据，不会自动重置密码。";
    else if (matches[0] && entries.some(other => other.ownerId === matches[0].id && (other.batch === entry.batch || (other.batchId && other.batchId === entry.batchId)))) row.reason = "该账号在本批次已有另一份报名，不能覆盖或自动合并。";
    else {
      row.action = matches[0] ? "link" : "create";
      row.loginEmail = matches[0]?.email || email;
      row.accountName = matches[0]?.name || c.name.trim();
      row.reason = matches[0] ? "绑定已有学生账号，保留原密码。" : "新建学生账号并关联此报名。";
    }
    // A reviewed row is invalidated if ownership, matching accounts or duplicate identities change.
    row.version = createHash("sha256").update(JSON.stringify({ row, target: matches.map(u => [u.id, u.role]), related: related.map(other => [other.id, other.ownerId, other.revision]).sort() })).digest("hex");
    return row;
  });
  return { rows, counts: { create: rows.filter(r => r.action === "create").length, link: rows.filter(r => r.action === "link").length, linked: rows.filter(r => r.action === "linked").length, blocked: rows.filter(r => r.action === "blocked").length } };
}
export async function provisionAccounts(user: User, body: Record<string, unknown>): Promise<AccountProvisionResult> {
  const items = body.items;
  if (!Array.isArray(items) || !items.length || items.length > 20 || items.some(item => !item || typeof item.id !== "string" || typeof item.version !== "string") || new Set(items.map(item => item.id)).size !== items.length) throw new BusinessError("每次请选择 1–20 份已检查的报名。");
  const reviewed = accountAudit();
  const plans = items.map(item => {
    const row = reviewed.rows.find(row => row.id === item.id);
    if (!row || row.version !== item.version || !["create", "link"].includes(row.action)) throw new BusinessError("账号或报名数据已变化，请重新检查后执行。", 409);
    return row;
  });
  const hashes = new Map<string, string>();
  // Slow password hashing happens before the SQLite write transaction.
  for (const row of plans) if (row.action === "create" && !hashes.has(row.email)) hashes.set(row.email, await hashPassword("1234567890"));
  return transaction(() => {
    const fresh = accountAudit();
    if (plans.some(plan => fresh.rows.find(row => row.id === plan.id)?.version !== plan.version)) throw new BusinessError("账号或报名数据已变化，请重新检查后执行。", 409);
    const db = businessDb();
    let created = 0;
    for (const plan of plans) {
      let target = db.prepare("SELECT id,name,email,role FROM users WHERE lower(trim(email))=?").get(plan.email) as unknown as User | undefined;
      const now = new Date().toISOString();
      if (!target) {
        const id = randomUUID();
        db.prepare("INSERT INTO users(id,name,email,role,createdAt,updatedAt) VALUES(?,?,?,'student',?,?)").run(id, plan.name.trim(), plan.email, now, now);
        db.prepare("INSERT INTO credentials(userId,passwordHash) VALUES(?,?)").run(id, hashes.get(plan.email)!);
        target = { id, name: plan.name.trim(), email: plan.email, role: "student", createdAt: now, updatedAt: now };
        created++;
      }
      if (target.role !== "student") throw new BusinessError("不能关联管理员账号。", 409);
      const c = candidate(plan.id);
      const revision = plan.revision + 1;
      const next = { ...c, userId: target.id, personId: target.id, revision, updatedAt: now };
      const result = db.prepare("UPDATE recruitment_candidates SET ownerId=?,payload=?,revision=? WHERE id=? AND ownerId IS NULL AND revision=?")
        .run(target.id, JSON.stringify(next), revision, plan.id, plan.revision);
      if (!result.changes) throw new BusinessError("报名已被更新，请重新检查。", 409);
      log(plan.id, `${c.name} · 管理员补齐学生账号并关联报名`, user.name);
    }
    return { created, linked: plans.length, audit: accountAudit() };
  });
}
export function correctAccountEmail(user: User, body: Record<string, unknown>) {
  if (typeof body.id !== "string" || typeof body.email !== "string" || typeof body.version !== "string") throw new BusinessError("请提供报名与有效邮箱。");
  const email = normalize(body.email);
  if (!validEmail(email)) throw new BusinessError("请输入有效的本人邮箱地址。");
  return transaction(() => {
    const row = accountAudit().rows.find(row => row.id === body.id);
    if (!row || row.version !== body.version || !row.canEditEmail) throw new BusinessError("数据已变化或报名已关联账号，请重新检查。", 409);
    const c = candidate(row.id);
    saveCandidate({ ...c, email, applicationData: { ...c.applicationData, email } }, row.revision);
    log(row.id, `${c.name} · 管理员核对并更正开户邮箱`, user.name);
    return accountAudit();
  });
}
