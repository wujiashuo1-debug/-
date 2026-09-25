import "server-only";
import type { User } from "@/types/auth";
import type { Interview } from "@/types/domain";
import type {
  BatchNoticeResponse,
  BatchNoticeResult,
  InterviewNotice,
  NoticeSession,
} from "@/types/notifications";
import { businessDb, candidate, candidates, transaction, saveCandidate, log, adminData } from "@/lib/recruitment/repository";
import { BusinessError } from "@/lib/recruitment/http";

let initialized=false;
function db() {
  const db = businessDb();
  if(initialized)return db;
  db.exec(`CREATE TABLE IF NOT EXISTS interview_notices(id TEXT PRIMARY KEY,candidateId TEXT NOT NULL REFERENCES recruitment_candidates(id),interviewId TEXT NOT NULL,version INTEGER NOT NULL,payload TEXT NOT NULL,UNIQUE(candidateId,interviewId));
    CREATE TABLE IF NOT EXISTS interview_notice_reads(noticeId TEXT NOT NULL REFERENCES interview_notices(id),userId TEXT NOT NULL REFERENCES users(id),version INTEGER NOT NULL,readAt TEXT NOT NULL,PRIMARY KEY(noticeId,userId));`);
  initialized=true;
  return db;
}
export function studentNotices(user: User): { notifications: InterviewNotice[] } {
  const rows = db().prepare(`SELECT n.payload,r.readAt FROM interview_notices n JOIN recruitment_candidates c ON c.id=n.candidateId
    LEFT JOIN interview_notice_reads r ON r.noticeId=n.id AND r.userId=? AND r.version=n.version
    WHERE c.ownerId=? ORDER BY json_extract(n.payload,'$.publishedAt') DESC,n.id DESC`).all(user.id,user.id);
  return { notifications: rows.map(row => ({ ...JSON.parse(String(row.payload)), readAt: row.readAt ? String(row.readAt) : null })) };
}
export function adminNotices(id: string) {
  const c = candidate(id);
  const rows = db().prepare(`SELECT n.payload,r.readAt FROM interview_notices n LEFT JOIN interview_notice_reads r ON r.noticeId=n.id AND r.userId=? AND r.version=n.version WHERE n.candidateId=? ORDER BY n.rowid DESC`).all(c.userId || "",id);
  return { linked: Boolean(c.userId), notifications: rows.map(row => ({ ...JSON.parse(String(row.payload)), readAt: row.readAt ? String(row.readAt) : null })) as InterviewNotice[] };
}
function field(body: Record<string,unknown>, key:string, max:number, required=true) {
  const value=body[key];
  if(typeof value!=="string" || value.length>max || (required&&!value.trim())) throw new BusinessError(`请填写有效的${({location:"面试地点",scheduledAt:"面试时间",owner:"负责人",instructions:"到场说明"} as Record<string,string>)[key]||key}。`);
  return value.trim();
}

const NOTICE_ACTIONS = ["publish","cancel"] as const;
type NoticeAction = (typeof NOTICE_ACTIONS)[number];
function noticeAction(value: unknown): NoticeAction {
  const action = String(value) as NoticeAction;
  if(!NOTICE_ACTIONS.includes(action)) throw new BusinessError("通知操作无效。");
  return action;
}

// datetime-local 在前后端都以「不带时区的北京时间字面量」流转，这里统一按 UTC+8 换算，
// 避免部署机器的本地时区影响校验结果。
function formatCst(ms: number) {
  return new Date(ms + 8 * 3600000).toISOString().slice(0, 16);
}
function cstMs(value: string) {
  return Date.parse(value + "+08:00");
}
/** 校验并原样返回北京时间字面量，保证存储格式与前端表单完全一致。 */
function parseCst(value: string) {
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)
    || !Number.isFinite(cstMs(value))
    || formatCst(cstMs(value))!==value
    || cstMs(value)<=Date.now())
    throw new BusinessError("请选择未来的有效面试时间（北京时间）。");
  return value;
}

interface NoticeInput {
  candidateId: string;
  expectedRevision: number;
  action: NoticeAction;
  /** 已校验的北京时间字面量；取消时忽略（沿用原安排）。 */
  scheduledAt: string;
  location: string;
  owner: string;
  instructions: string;
}

/**
 * 单人通知的写入核心：发布或取消一次面试安排，并推进面试记录。
 * 必须在 transaction() 内调用——批量流程按人开事务，才能做到「一个人失败不牵连其他人」。
 */
function commitNotice(user: User, input: NoticeInput) {
  const id = input.candidateId;
  const c = candidate(id);
  if (input.expectedRevision !== c.revision) throw new BusinessError("档案或面试安排已更新，请刷新核对后再发布。",409);
  const previous = c.interviews.at(-1);
  if (previous?.status === "已完成") throw new BusinessError("面试已完成，不能再修改或取消本次通知。");
  const row = previous ? db().prepare("SELECT payload FROM interview_notices WHERE candidateId=? AND interviewId=?").get(id,previous.id) : undefined;
  const old: InterviewNotice|null = row ? JSON.parse(String(row.payload)) : null;
  const cancelling = input.action === "cancel";
  if (cancelling && (!old || old.state === "cancelled")) throw new BusinessError("没有可以取消的面试通知。");
  const time = cancelling ? old!.scheduledAt : input.scheduledAt;
  const location = cancelling ? old!.location : input.location;
  const instructions = input.instructions;
  const owner = cancelling ? previous!.owner : input.owner;
  if (cancelling && !instructions) throw new BusinessError("请填写取消说明，方便学生了解后续安排。");
  const interviewId = previous?.id || crypto.randomUUID();
  const notificationId = old?.id || crypto.randomUUID();
  const next: Interview = {...(previous||{id:interviewId,notes:"",answers:"",assessment:"",score:0,additionalNotes:"",passed:false}),scheduledAt:time,owner,status:"待面试",location,instructions,notificationId,noticeState:cancelling?"cancelled":"published"};
  const notification: Omit<InterviewNotice,"readAt"> = {id:notificationId,candidateId:id,interviewId,version:(old?.version||0)+1,title:cancelling?"面试取消通知":old?"面试安排更新":"面试邀请",batch:c.recruitmentBatch,scheduledAt:time,location,instructions,state:cancelling?"cancelled":"published",publishedAt:new Date().toISOString()};
  db().prepare("INSERT INTO interview_notices(id,candidateId,interviewId,version,payload) VALUES(?,?,?,?,?) ON CONFLICT(candidateId,interviewId) DO UPDATE SET version=excluded.version,payload=excluded.payload").run(notificationId,id,interviewId,notification.version,JSON.stringify(notification));
  saveCandidate({...c,interviews:previous?c.interviews.map(i=>i.id===interviewId?next:i):[...c.interviews,next],status:c.finalDecision?c.status:cancelling?c.status:"待面试"},c.revision||0);
  log(id,`${c.name} · ${notification.title}：${time.replace("T"," ")}（北京时间） · ${location}`,user.name);
  return { notice: notification, name: c.name, linked: Boolean(c.userId) };
}

/** 单人发布 / 取消：由面试详情页的「面试通知」面板调用。 */
export function publishInterview(user: User, body: Record<string,unknown>) {
  db();
  return transaction(() => {
    const id=field(body,"candidateId",100); const c=candidate(id);
    if(body.revision!==c.revision) throw new BusinessError("档案或面试安排已更新，请刷新核对后再发布。",409);
    const action = noticeAction(body.action);
    const cancelling = action === "cancel";
    commitNotice(user, {
      candidateId: id,
      expectedRevision: body.revision as number,
      action,
      scheduledAt: cancelling ? "" : parseCst(field(body,"scheduledAt",16)),
      location: cancelling ? "" : field(body,"location",300),
      owner: cancelling ? "" : field(body,"owner",100),
      instructions: field(body,"instructions",2000,false),
    });
    return { ...adminNotices(id), data: adminData() };
  });
}

const MAX_BATCH = 200;
const MAX_STAGGER = 240;

/**
 * 批量发布 / 取消面试安排：一次通知多位候选人。
 * 时间、地点、负责人、到场说明由整批共享；可选按勾选顺序错峰（每人间隔 N 分钟）。
 * 逐人独立事务 + 逐人结果，单个人失败不会影响其他人，也不会回滚已完成的写入。
 */
export function publishInterviewBatch(user: User, body: Record<string,unknown>): BatchNoticeResponse {
  db();
  const action = noticeAction(body.action ?? "publish");
  const cancelling = action === "cancel";
  const raw = body.targets;
  if(!Array.isArray(raw) || !raw.length) throw new BusinessError("请先勾选需要通知的候选人。");
  if(raw.length > MAX_BATCH) throw new BusinessError(`一次最多处理 ${MAX_BATCH} 人，请分批操作。`);
  const targets: { id: string; revision: number }[] = [];
  const seen = new Set<string>();
  for(const item of raw) {
    const value = item as Record<string,unknown>;
    const id = typeof value?.id === "string" ? value.id.trim() : "";
    if(!id || id.length>100) throw new BusinessError("候选人信息不完整。");
    if(seen.has(id)) throw new BusinessError("候选人重复，请刷新页面后重试。");
    seen.add(id);
    targets.push({ id, revision: Number(value.revision) });
  }
  const rawStagger = body.staggerMinutes === undefined ? 0 : Number(body.staggerMinutes);
  if(!Number.isInteger(rawStagger) || rawStagger < 0 || rawStagger > MAX_STAGGER)
    throw new BusinessError(`错峰间隔需为 0 到 ${MAX_STAGGER} 之间的整数分钟。`);
  const stagger = rawStagger;
  const instructions = field(body,"instructions",2000,false);
  let baseTime = 0;
  let location = "";
  let owner = "";
  if(cancelling) {
    if(!instructions) throw new BusinessError("请填写取消说明，方便学生了解后续安排。");
  } else {
    baseTime = cstMs(parseCst(field(body,"scheduledAt",16)));
    location = field(body,"location",300);
    owner = typeof body.owner === "string" ? body.owner.trim() : "";
    if(owner.length>100) throw new BusinessError("请填写有效的负责人。");
  }

  const results: BatchNoticeResult[] = [];
  targets.forEach((target,index) => {
    let name = "";
    const time = cancelling ? "" : formatCst(baseTime + index*stagger*60000);
    try {
      const c = candidate(target.id);
      name = c.name;
      if(!Number.isFinite(target.revision) || target.revision !== c.revision)
        throw new BusinessError("档案已有新修改，请刷新后再通知。",409);
      const previous = c.interviews.at(-1);
      if(previous?.status === "已完成") throw new BusinessError("面试已完成，不能再修改或取消通知。");
      const row = previous ? db().prepare("SELECT payload FROM interview_notices WHERE candidateId=? AND interviewId=?").get(target.id,previous.id) : undefined;
      const old: InterviewNotice|null = row ? JSON.parse(String(row.payload)) : null;
      if(cancelling && (!old || old.state === "cancelled")) throw new BusinessError("没有可以取消的面试通知。");
      const finalOwner = cancelling ? "" : (owner || previous?.owner || user.name);
      // 安排没变就不重复推送，避免误触把整批人重新打成未读。
      if(!cancelling && old?.state === "published"
        && old.scheduledAt === time
        && old.location === location
        && old.instructions === instructions
        && previous?.owner === finalOwner) {
        results.push({ id: target.id, name, state: "skipped", message: "与已发布的安排一致，无需重复通知。", scheduledAt: time });
        return;
      }
      const saved = transaction(() => commitNotice(user, {
        candidateId: target.id,
        expectedRevision: c.revision || 0,
        action,
        scheduledAt: time,
        location,
        owner: finalOwner,
        instructions,
      }));
      results.push({
        id: target.id,
        name: saved.name,
        state: "published",
        message: cancelling
          ? "已发布取消通知。"
          : saved.linked
            ? `已发布${saved.notice.title}。`
            : "已发布，但该报名尚未关联学生账号，学生暂时看不到通知。",
        scheduledAt: saved.notice.scheduledAt,
      });
    } catch(error) {
      results.push({ id: target.id, name, state: "failed", message: error instanceof BusinessError ? error.message : "发布失败，请稍后重试。", scheduledAt: time });
    }
  });
  const summary = {
    published: results.filter(r => r.state === "published").length,
    skipped: results.filter(r => r.state === "skipped").length,
    failed: results.filter(r => r.state === "failed").length,
  };
  return { results, summary };
}
/** 把已发布且未撤销的面试通知，按「同一时间 + 同一地点」归并成场次。 */
export function publishedSessions(): { sessions: NoticeSession[] } {
  const names = new Map(candidates().map((c) => [c.id, c.name]));
  const rows = db().prepare("SELECT candidateId,payload FROM interview_notices ORDER BY rowid").all();
  const map = new Map<string, NoticeSession>();
  for (const row of rows) {
    let notice: Record<string, unknown>;
    try { notice = JSON.parse(String(row.payload)); } catch { continue; }
    if (notice.state !== "published") continue;
    const scheduledAt = String(notice.scheduledAt || "");
    const location = String(notice.location || "");
    if (!scheduledAt) continue;
    const key = `${scheduledAt}|${location}`;
    if (!map.has(key)) {
      map.set(key, { key, scheduledAt, location, instructions: String(notice.instructions || ""), candidateIds: [], names: [] });
    }
    const session = map.get(key)!;
    const id = String(row.candidateId);
    if (!session.candidateIds.includes(id)) {
      session.candidateIds.push(id);
      session.names.push(names.get(id) || "(找不到候选人)");
    }
  }
  return { sessions: [...map.values()].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)) };
}

/**
 * 静默撤回：删掉面试通知及其已读记录，并清掉候选人档案上的通知标记。
 * 学生端会完全看不到原安排，也**不会**收到任何消息——与「取消面试」有本质区别。
 */
export function withdrawNotices(user: User, body: Record<string,unknown>): BatchNoticeResponse {
  db();
  const raw = body.targets;
  if(!Array.isArray(raw) || !raw.length) throw new BusinessError("请先勾选需要撤回的候选人。");
  if(raw.length > MAX_BATCH) throw new BusinessError(`一次最多处理 ${MAX_BATCH} 人，请分批操作。`);
  const targets: { id: string; revision: number }[] = [];
  const seen = new Set<string>();
  for(const item of raw) {
    const value = item as Record<string,unknown>;
    const id = typeof value?.id === "string" ? value.id.trim() : "";
    if(!id || id.length>100) throw new BusinessError("候选人信息不完整。");
    if(seen.has(id)) throw new BusinessError("候选人重复，请刷新页面后重试。");
    seen.add(id);
    targets.push({ id, revision: Number(value.revision) });
  }
  const results: BatchNoticeResult[] = [];
  for(const target of targets) {
    let name = "";
    try {
      const c = candidate(target.id);
      name = c.name;
      if(!Number.isFinite(target.revision) || target.revision !== c.revision)
        throw new BusinessError("档案已有新修改，请刷新后再试。",409);
      const count = Number((db().prepare("SELECT COUNT(*) AS c FROM interview_notices WHERE candidateId=?").get(target.id) as { c: number }).c);
      const last = c.interviews.at(-1);
      if(!count && !last?.notificationId) throw new BusinessError("这个人没有可撤回的面试通知。",409);
      transaction(() => {
        db().prepare("DELETE FROM interview_notice_reads WHERE noticeId IN (SELECT id FROM interview_notices WHERE candidateId=?)").run(target.id);
        db().prepare("DELETE FROM interview_notices WHERE candidateId=?").run(target.id);
        if(last?.notificationId || last?.noticeState) {
          const interviews = [...c.interviews];
          const cleaned: Interview = { ...interviews[interviews.length - 1] };
          delete cleaned.notificationId;
          delete cleaned.noticeState;
          interviews[interviews.length - 1] = cleaned;
          saveCandidate({...c, interviews}, c.revision || 0);
        }
      });
      log(target.id, `${c.name} · 静默撤回面试通知 ${count} 条（未通知学生）`, user.name);
      results.push({ id: target.id, name, state: "published", message: `已静默撤回 ${count} 条通知，学生端看不到原安排，也不会收到消息。`, scheduledAt: "" });
    } catch(error) {
      results.push({ id: target.id, name, state: "failed", message: error instanceof BusinessError ? error.message : "撤回失败，请稍后重试。", scheduledAt: "" });
    }
  }
  const summary = {
    published: results.filter(r => r.state === "published").length,
    skipped: results.filter(r => r.state === "skipped").length,
    failed: results.filter(r => r.state === "failed").length,
  };
  return { results, summary };
}
export function readNotice(user:User,body:Record<string,unknown>) {
  db();
  return transaction(()=>{
    const id=field(body,"id",100);
    const row=db().prepare("SELECT n.version FROM interview_notices n JOIN recruitment_candidates c ON c.id=n.candidateId WHERE n.id=? AND c.ownerId=?").get(id,user.id);
    if(!row)throw new BusinessError("未找到这条通知。",404);
    if(row.version!==body.version)throw new BusinessError("面试通知已有更新，请查看最新安排。",409);
    db().prepare("INSERT INTO interview_notice_reads(noticeId,userId,version,readAt) VALUES(?,?,?,?) ON CONFLICT(noticeId,userId) DO UPDATE SET version=excluded.version,readAt=CASE WHEN interview_notice_reads.version=excluded.version THEN interview_notice_reads.readAt ELSE excluded.readAt END").run(id,user.id,body.version as number,new Date().toISOString());
    return studentNotices(user);
  });
}

export function noticesVersion(userId:string) {
 return JSON.stringify(db().prepare(`SELECT n.id,n.version,r.version AS readVersion,r.readAt FROM interview_notices n JOIN recruitment_candidates c ON c.id=n.candidateId LEFT JOIN interview_notice_reads r ON r.noticeId=n.id AND r.userId=? WHERE c.ownerId=? ORDER BY n.id`).all(userId,userId));
}
