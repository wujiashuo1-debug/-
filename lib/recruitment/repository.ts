import "server-only";
import { database } from "@/lib/auth/sqlite";
import type {
  AppData,
  Candidate,
  ActivityLog,
  RecruitmentBatch,
} from "@/types/domain";
import { BusinessError } from "./http";
let initialized = false;
export function businessDb() {
  const db = database();
  if (!initialized) {
    db.exec(`CREATE TABLE IF NOT EXISTS recruitment_candidates(id TEXT PRIMARY KEY,ownerId TEXT REFERENCES users(id),batch TEXT NOT NULL,revision INTEGER NOT NULL,payload TEXT NOT NULL,UNIQUE(ownerId,batch));
CREATE TABLE IF NOT EXISTS recruitment_batches(id TEXT PRIMARY KEY,name TEXT NOT NULL UNIQUE,payload TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS recruitment_activities(id TEXT PRIMARY KEY,candidateId TEXT NOT NULL,payload TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS recruitment_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);`);
    if (!db.prepare("PRAGMA table_info(recruitment_candidates)").all().some(column => column.name === "batchId")) {
      db.exec("ALTER TABLE recruitment_candidates ADD COLUMN batchId TEXT REFERENCES recruitment_batches(id)");
    }
    db.exec("UPDATE recruitment_candidates SET batchId=(SELECT id FROM recruitment_batches WHERE name=recruitment_candidates.batch) WHERE batchId IS NULL; CREATE UNIQUE INDEX IF NOT EXISTS candidate_owner_batch_id ON recruitment_candidates(ownerId,batchId) WHERE ownerId IS NOT NULL AND batchId IS NOT NULL;");
    db.exec("UPDATE recruitment_candidates SET payload=json_set(payload,'$.source',CASE json_extract(payload,'$.source') WHEN 'student_form' THEN 'student_web_form' WHEN 'student_upload' THEN 'student_docx_upload' WHEN 'admin_upload' THEN 'admin_docx_upload' ELSE 'admin_manual' END) WHERE json_extract(payload,'$.source') IN ('student_form','student_upload','admin_upload','manual_entry');");
    initialized = true;
  }
  return db;
}
export function transaction<T>(run: () => T): T {
  const db = businessDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = run();
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export function candidates(ownerId?: string): Candidate[] {
  const db = businessDb();
  return (
    ownerId
      ? db
          .prepare(
            "SELECT payload FROM recruitment_candidates WHERE ownerId=? ORDER BY rowid DESC",
          )
          .all(ownerId)
      : db
          .prepare(
            "SELECT payload FROM recruitment_candidates ORDER BY rowid DESC",
          )
          .all()
  ).map((r) => JSON.parse(String(r.payload))).filter((c: Candidate) => !c.isDemo);
}
export function candidate(id: string): Candidate {
  const row = businessDb()
    .prepare("SELECT payload FROM recruitment_candidates WHERE id=?")
    .get(id);
  if (!row) throw new BusinessError("未找到这份档案。", 404);
  const c: Candidate = JSON.parse(String(row.payload));
  if(c.isDemo)throw new BusinessError("未找到这份档案。",404);
  return c;
}
export function batches(): RecruitmentBatch[] {
  return businessDb()
    .prepare("SELECT payload FROM recruitment_batches ORDER BY name DESC")
    .all()
    .map((r) => JSON.parse(String(r.payload)));
}
export function adminData(compact = false): AppData {
  return {
    version: 1,
    candidates: compact ? businessDb().prepare("SELECT json_remove(payload,'$.parsedText','$.applicationData') AS payload FROM recruitment_candidates ORDER BY rowid DESC").all().map(r => ({...JSON.parse(String(r.payload)),parsedText:""})).filter((c:Candidate)=>!c.isDemo) : candidates(),
    batches: batches(),
    activities: businessDb()
      .prepare("SELECT payload FROM recruitment_activities ORDER BY rowid DESC")
      .all()
      .map((r) => JSON.parse(String(r.payload))),
  };
}
export function insertCandidate(c: Candidate) {
  businessDb()
    .prepare("INSERT INTO recruitment_candidates(id,ownerId,batch,revision,payload,batchId) VALUES(?,?,?,?,?,?)")
    .run(
      c.id,
      c.userId || null,
      c.recruitmentBatch,
      c.revision || 0,
      JSON.stringify(c),
      c.recruitmentBatchId || batches().find(batch => batch.name === c.recruitmentBatch)?.id || null,
    );
}
export function saveCandidate(c: Candidate, expected: number) {
  const next = {
    ...c,
    revision: expected + 1,
    updatedAt: new Date().toISOString(),
  };
  const result = businessDb()
    .prepare(
      "UPDATE recruitment_candidates SET payload=?,revision=? WHERE id=? AND revision=?",
    )
    .run(JSON.stringify(next), expected + 1, c.id, expected);
  if (!result.changes)
    throw new BusinessError(
      "这份档案已有新修改。请刷新页面后重试，当前修改未覆盖服务器记录。",
      409,
    );
  return next;
}
export function log(candidateId: string, action: string, actor: string) {
  const a: ActivityLog = {
    id: crypto.randomUUID(),
    candidateId,
    action,
    actor,
    createdAt: new Date().toISOString(),
  };
  businessDb()
    .prepare("INSERT INTO recruitment_activities VALUES(?,?,?)")
    .run(a.id, candidateId, JSON.stringify(a));
}
