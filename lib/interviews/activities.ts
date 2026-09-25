import "server-only";
import type { User } from "@/types/auth";
import type { Candidate, Interview } from "@/types/domain";
import type {
  ActivityNotifyResult,
  ActivityWriteBackResult,
  Criteria,
  CriteriaItem,
  GroupMember,
  InterviewActivity,
  InterviewGroup,
} from "@/types/interview-activities";
import { activityStatuses, conclusions } from "@/types/interview-activities";
import { criteriaScore, memberScore } from "@/lib/interviews/scoring";
import { businessDb, transaction, candidate as loadCandidate, candidates, batches, saveCandidate, log, adminData } from "@/lib/recruitment/repository";
import { publishInterviewBatch } from "@/lib/notifications/service";
import { BusinessError } from "@/lib/recruitment/http";

let initialized = false;
function db() {
  const database = businessDb();
  if (initialized) return database;
  database.exec(`CREATE TABLE IF NOT EXISTS interview_activities(
    id TEXT PRIMARY KEY,
    batch TEXT NOT NULL,
    revision INTEGER NOT NULL,
    payload TEXT NOT NULL);`);
  initialized = true;
  return database;
}

const MAX_GROUPS = 50;
const MAX_PARTICIPANTS = 500;
const MAX_CRITERIA = 20;

/** 新活动的预置标准：先用一套合理的骨架，具体维度你们在界面上改。 */
export const DEFAULT_TEAM_CRITERIA: Criteria = [
  { id: "team-collab", name: "协作配合", weight: 30, max: 5, description: "是否主动补位、倾听他人，把讨论往前推" },
  { id: "team-contribute", name: "讨论贡献", weight: 30, max: 5, description: "观点是否具体、有信息量，而不只是附和" },
  { id: "team-problem", name: "问题解决", weight: 25, max: 5, description: "面对给定问题时拆解与推进的思路" },
  { id: "team-time", name: "时间把控", weight: 15, max: 5, description: "能否在有限时间里收敛出结论" },
];
export const DEFAULT_INDIVIDUAL_CRITERIA: Criteria = [
  { id: "self-express", name: "沟通表达", weight: 20, max: 5, description: "能否说清自己的经历和想法" },
  { id: "self-initiative", name: "主动性", weight: 20, max: 5, description: "是否主动推进过事情，而不只是被安排" },
  { id: "self-basis", name: "专业基础", weight: 20, max: 5 },
  { id: "self-learning", name: "学习潜力", weight: 20, max: 5 },
  { id: "self-fit", name: "团队适配", weight: 20, max: 5 },
];

// ---------- 校验 ----------

function text(value: unknown, max: number, label: string, required = true) {
  if (typeof value !== "string" || value.length > max || (required && !value.trim()))
    throw new BusinessError(`请填写有效的${label}。`);
  return value.trim();
}
function optionalText(value: unknown, max: number, label: string) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string" || value.length > max) throw new BusinessError(`${label}过长或格式不正确。`);
  return value.trim();
}
function integer(value: unknown, min: number, max: number, label: string) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new BusinessError(`${label}需为 ${min} 到 ${max} 之间的整数。`);
  return n;
}
/** 面试时间统一用不带时区的北京时间字面量；空字符串表示「还没定」。 */
function cstTime(value: unknown, label: string) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw) || !Number.isFinite(Date.parse(raw + "+08:00")))
    throw new BusinessError(`${label}格式不正确。`);
  return raw;
}
function criteria(value: unknown, label: string): Criteria {
  if (!Array.isArray(value) || value.length > MAX_CRITERIA) throw new BusinessError(`${label}最多 ${MAX_CRITERIA} 条。`);
  const ids = new Set<string>();
  return value.map((raw, index) => {
    const item = raw as Record<string, unknown>;
    const id = text(item.id, 100, `${label}第 ${index + 1} 条的编号`);
    if (ids.has(id)) throw new BusinessError(`${label}的维度编号重复。`);
    ids.add(id);
    const parsed: CriteriaItem = {
      id,
      name: text(item.name, 100, `${label}第 ${index + 1} 条的维度名`),
      weight: integer(item.weight, 0, 100, `${label}「${String(item.name)}」的权重`),
      max: integer(item.max, 1, 100, `${label}「${String(item.name)}」的满分`),
    };
    if (item.description !== undefined) parsed.description = optionalText(item.description, 500, `${label}的评分说明`);
    return parsed;
  });
}
/** 得分只允许落在自己那套标准里，且不超过该项满分。 */
function scores(value: unknown, list: Criteria, label: string) {
  if (value === undefined || value === null) return {};
  if (typeof value !== "object" || Array.isArray(value)) throw new BusinessError(`${label}格式不正确。`);
  const result: Record<string, number> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    const item = list.find((c) => c.id === key);
    if (!item) throw new BusinessError(`${label}里的「${key}」不在考核标准中。`);
    if (raw === "" || raw === null || raw === undefined) continue;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > item.max) throw new BusinessError(`${label}「${item.name}」需为 0 到 ${item.max} 之间的分数。`);
    result[key] = n;
  }
  return result;
}

// ---------- 读写 ----------

export function listActivities(): InterviewActivity[] {
  return db().prepare("SELECT payload FROM interview_activities ORDER BY rowid DESC").all()
    .map((row) => JSON.parse(String(row.payload)) as InterviewActivity);
}
export function activity(id: string): InterviewActivity {
  const row = db().prepare("SELECT payload FROM interview_activities WHERE id=?").get(id);
  if (!row) throw new BusinessError("未找到这个面试活动。", 404);
  return JSON.parse(String(row.payload)) as InterviewActivity;
}
function saveActivity(next: InterviewActivity, expected: number) {
  const value = { ...next, revision: expected + 1, updatedAt: new Date().toISOString() };
  const result = db().prepare("UPDATE interview_activities SET payload=?,revision=? WHERE id=? AND revision=?")
    .run(JSON.stringify(value), expected + 1, next.id, expected);
  if (!result.changes) throw new BusinessError("这个面试活动已有新修改，请刷新页面后重试。", 409);
  return value;
}

export function createActivity(user: User, body: Record<string, unknown>) {
  db();
  const name = text(body.name, 100, "活动名称");
  const batchName = text(body.batch, 100, "招新批次");
  if (!batches().some((b) => b.name === batchName)) throw new BusinessError("请选择一个存在的招新批次。");
  // copyFrom：把上一场的标准模板复制过来，省得每次重填。
  const source = typeof body.copyFrom === "string" && body.copyFrom ? activity(body.copyFrom) : null;
  const now = new Date().toISOString();
  const value: InterviewActivity = {
    id: crypto.randomUUID(),
    name,
    batch: batchName,
    scheduledAt: cstTime(body.scheduledAt, "面试时间"),
    location: optionalText(body.location, 300, "面试地点"),
    instructions: optionalText(body.instructions, 2000, "到场说明") || "请按时到场参加面试，无需在网站提交面试材料。",
    teamWeight: integer(body.teamWeight ?? 30, 0, 100, "组级分权重"),
    defaultTeamCriteria: source ? source.defaultTeamCriteria.map((i) => ({ ...i })) : DEFAULT_TEAM_CRITERIA.map((i) => ({ ...i })),
    defaultIndividualCriteria: source ? source.defaultIndividualCriteria.map((i) => ({ ...i })) : DEFAULT_INDIVIDUAL_CRITERIA.map((i) => ({ ...i })),
    participantIds: [],
    groups: [],
    status: "筹备中",
    createdBy: user.name,
    createdAt: now,
    updatedAt: now,
    revision: 0,
  };
  db().prepare("INSERT INTO interview_activities(id,batch,revision,payload) VALUES(?,?,?,?)")
    .run(value.id, value.batch, 0, JSON.stringify(value));
  return { activity: value, activities: listActivities() };
}

function parseGroups(value: unknown, participantIds: string[]): InterviewGroup[] {
  if (!Array.isArray(value) || value.length > MAX_GROUPS) throw new BusinessError(`一个活动最多 ${MAX_GROUPS} 个小组。`);
  const participant = new Set(participantIds);
  const groupIds = new Set<string>();
  const assigned = new Set<string>();
  const allowed = new Set<string>(conclusions);
  return value.map((raw, index) => {
    const group = raw as Record<string, unknown>;
    const id = text(group.id, 100, `第 ${index + 1} 组的编号`);
    if (groupIds.has(id)) throw new BusinessError("小组编号重复。");
    groupIds.add(id);
    const teamCriteria = criteria(group.teamCriteria ?? [], `第 ${index + 1} 组的统一考核标准`);
    const members: GroupMember[] = [];
    if (!Array.isArray(group.members) || group.members.length > MAX_PARTICIPANTS) throw new BusinessError(`第 ${index + 1} 组的成员列表格式不正确。`);
    for (const rawMember of group.members) {
      const member = rawMember as Record<string, unknown>;
      const candidateId = text(member.candidateId, 100, `第 ${index + 1} 组的成员`);
      if (!participant.has(candidateId)) throw new BusinessError("小组成员必须先加入参与者池。");
      // 同一个人只能在一个组里，换组时要先从原组移出。
      if (assigned.has(candidateId)) throw new BusinessError("同一个人不能同时出现在两个小组里。");
      assigned.add(candidateId);
      const individualCriteria = criteria(member.criteria ?? [], `第 ${index + 1} 组组员的个人考核标准`);
      const conclusion = String(member.conclusion ?? "") as GroupMember["conclusion"];
      if (!allowed.has(conclusion)) throw new BusinessError("面试结论取值不正确。");
      members.push({
        candidateId,
        criteria: individualCriteria,
        scores: scores(member.scores, individualCriteria, "个人考核标准得分"),
        comment: optionalText(member.comment, 5000, "个人评语"),
        conclusion,
      });
    }
    return {
      id,
      name: text(group.name, 100, `第 ${index + 1} 组的组名`),
      mode: group.mode === "individual" ? "individual" : "group",
      scheduledAt: cstTime(group.scheduledAt, `第 ${index + 1} 组的面试时间`),
      location: optionalText(group.location, 300, `第 ${index + 1} 组的地点`),
      owner: optionalText(group.owner, 100, `第 ${index + 1} 组的面试官`),
      minutesPerHead: integer(group.minutesPerHead ?? 0, 0, 240, `第 ${index + 1} 组的每人时长`),
      teamCriteria,
      teamScores: scores(group.teamScores, teamCriteria, "统一考核标准得分"),
      teamComment: optionalText(group.teamComment, 5000, "组级评语"),
      members,
    };
  });
}

/**
 * 从已通知的场次批量建活动：一个场次 → 一个活动，人员直接带进来。
 * 名字按时间自动生成（如「9.15 晚面试」），之后可以在界面上改。
 */
export function createFromSessions(user: User, body: Record<string, unknown>) {
  db();
  const raw = body.sessions;
  if (!Array.isArray(raw) || !raw.length) throw new BusinessError("请先选择要建活动的场次。");
  if (raw.length > 20) throw new BusinessError("一次最多建 20 个活动。");
  const all = candidates();
  const known = new Map(all.map((c) => [c.id, c]));
  const created: InterviewActivity[] = [];
  return transaction(() => {
    for (const item of raw) {
      const value = item as Record<string, unknown>;
      const scheduledAt = cstTime(value.scheduledAt, "场次时间");
      if (!scheduledAt) throw new BusinessError("这个场次没有面试时间，无法建活动。");
      if (!Array.isArray(value.candidateIds) || !value.candidateIds.length) throw new BusinessError("这个场次没有可加入的候选人。");
      const participantIds: string[] = [];
      for (const id of value.candidateIds) {
        const candidateId = text(id, 100, "参与者");
        if (!known.has(candidateId)) throw new BusinessError("场次里包含找不到的候选人，请刷新后重试。");
        if (!participantIds.includes(candidateId)) participantIds.push(candidateId);
      }
      const [date, time] = scheduledAt.split("T");
      const month = Number(date.slice(5, 7));
      const day = Number(date.slice(8, 10));
      const hour = Number((time || "00:00").slice(0, 2));
      const now = new Date().toISOString();
      const value2: InterviewActivity = {
        id: crypto.randomUUID(),
        name: `${month}.${day} ${hour >= 17 ? "晚" : ""}面试`,
        batch: known.get(participantIds[0])?.recruitmentBatch || batches()[0]?.name || "",
        scheduledAt,
        location: optionalText(value.location, 300, "面试地点"),
        instructions: optionalText(value.instructions, 2000, "到场说明") || "请按时到场参加面试，无需在网站提交面试材料。",
        teamWeight: 30,
        defaultTeamCriteria: DEFAULT_TEAM_CRITERIA.map((i) => ({ ...i })),
        defaultIndividualCriteria: DEFAULT_INDIVIDUAL_CRITERIA.map((i) => ({ ...i })),
        participantIds,
        groups: [],
        status: "筹备中",
        createdBy: user.name,
        createdAt: now,
        updatedAt: now,
        revision: 0,
      };
      db().prepare("INSERT INTO interview_activities(id,batch,revision,payload) VALUES(?,?,?,?)").run(value2.id, value2.batch, 0, JSON.stringify(value2));
      created.push(value2);
    }
    return { created, activities: listActivities() };
  });
}

export function updateActivity(user: User, body: Record<string, unknown>) {
  db();
  return transaction(() => {
    const id = text(body.id, 100, "活动编号");
    const current = activity(id);
    if (body.revision !== current.revision) throw new BusinessError("这个面试活动已有新修改，请刷新页面后重新编辑。", 409);
    const participantIds = Array.isArray(body.participantIds)
      ? body.participantIds.map((value) => text(value, 100, "参与者"))
      : current.participantIds;
    if (participantIds.length > MAX_PARTICIPANTS) throw new BusinessError(`一个活动最多 ${MAX_PARTICIPANTS} 位参与者。`);
    if (new Set(participantIds).size !== participantIds.length) throw new BusinessError("参与者重复。");
    const known = new Set(candidates().map((c) => c.id));
    for (const participantId of participantIds)
      if (!known.has(participantId)) throw new BusinessError("参与者里包含找不到的候选人，请刷新后重试。");

    const status = body.status === undefined ? current.status : String(body.status);
    if (!activityStatuses.includes(status as InterviewActivity["status"])) throw new BusinessError("活动状态取值不正确。");
    const next: InterviewActivity = {
      ...current,
      name: body.name === undefined ? current.name : text(body.name, 100, "活动名称"),
      scheduledAt: body.scheduledAt === undefined ? current.scheduledAt : cstTime(body.scheduledAt, "面试时间"),
      location: body.location === undefined ? current.location : optionalText(body.location, 300, "面试地点"),
      instructions: body.instructions === undefined ? current.instructions : optionalText(body.instructions, 2000, "到场说明"),
      teamWeight: body.teamWeight === undefined ? current.teamWeight : integer(body.teamWeight, 0, 100, "组级分权重"),
      defaultTeamCriteria: body.defaultTeamCriteria === undefined ? current.defaultTeamCriteria : criteria(body.defaultTeamCriteria, "统一考核标准模板"),
      defaultIndividualCriteria: body.defaultIndividualCriteria === undefined ? current.defaultIndividualCriteria : criteria(body.defaultIndividualCriteria, "个人考核标准模板"),
      participantIds,
      groups: body.groups === undefined ? current.groups : parseGroups(body.groups, participantIds),
      status: status as InterviewActivity["status"],
    };
    return { activity: saveActivity(next, current.revision), activities: listActivities() };
  });
}

export function deleteActivity(user: User, body: Record<string, unknown>) {
  db();
  return transaction(() => {
    const id = text(body.id, 100, "活动编号");
    const current = activity(id);
    if (body.revision !== current.revision) throw new BusinessError("这个面试活动已有新修改，请刷新页面后重试。", 409);
    db().prepare("DELETE FROM interview_activities WHERE id=?").run(id);
    return { activities: listActivities() };
  });
}

/** 按组发通知：每个组用自己的时间、地点、面试官，逐个单独面的组按「每人时长」错峰。 */
export function notifyActivity(user: User, body: Record<string, unknown>) {
  db();
  const current = activity(text(body.id, 100, "活动编号"));
  const wanted = Array.isArray(body.groupIds) && body.groupIds.length
    ? new Set(body.groupIds.map((value) => String(value)))
    : null;
  const targets = current.groups.filter((group) => (wanted ? wanted.has(group.id) : true));
  if (!targets.length) throw new BusinessError("请先选择要通知的小组。");
  const revisions = new Map(candidates().map((c) => [c.id, c.revision]));
  const reports: ActivityNotifyResult[] = [];
  for (const group of targets) {
    const base: ActivityNotifyResult = { groupId: group.id, groupName: group.name, scheduledAt: group.scheduledAt, location: group.location, published: 0, skipped: 0, failed: 0, results: [] };
    if (!group.members.length) {
      base.failed = 0;
      reports.push({ ...base, results: [{ id: group.id, name: group.name, state: "skipped", message: "这个组还没有成员。", scheduledAt: "" }] });
      continue;
    }
    if (!group.scheduledAt || !group.location) {
      reports.push({ ...base, failed: group.members.length, results: [{ id: group.id, name: group.name, state: "failed", message: "请先填好这个组的时间和地点。", scheduledAt: "" }] });
      continue;
    }
    if (group.mode === "individual" && !group.minutesPerHead) {
      reports.push({ ...base, failed: group.members.length, results: [{ id: group.id, name: group.name, state: "failed", message: "逐个单独面需要填「每人时长」，否则没法排出顺序时间。", scheduledAt: "" }] });
      continue;
    }
    try {
      const result = publishInterviewBatch(user, {
        action: "publish",
        targets: group.members.map((member) => ({ id: member.candidateId, revision: revisions.get(member.candidateId) ?? -1 })),
        scheduledAt: group.scheduledAt,
        location: group.location,
        owner: group.owner,
        instructions: current.instructions,
        staggerMinutes: group.mode === "individual" ? group.minutesPerHead : 0,
      });
      reports.push({ ...base, ...result.summary, results: result.results });
    } catch (error) {
      reports.push({
        ...base,
        failed: group.members.length,
        results: [{ id: group.id, name: group.name, state: "failed", message: error instanceof BusinessError ? error.message : "发送失败，请稍后重试。", scheduledAt: "" }],
      });
    }
  }
  return { activity: activity(current.id), reports };
}

function blankInterview(group: InterviewGroup, owner: string): Interview {
  return {
    id: crypto.randomUUID(),
    scheduledAt: group.scheduledAt,
    owner: owner || group.owner,
    status: "待面试",
    notes: "",
    answers: "",
    assessment: "",
    score: 0,
    additionalNotes: "",
    passed: false,
  };
}

const MARKER = "【面试活动】";

/** 把活动里的评分与结论写回候选人档案；只有结论「通过」的人会推进到待二次评估。 */
export function finaliseActivity(user: User, body: Record<string, unknown>) {
  db();
  const current = activity(text(body.id, 100, "活动编号"));
  const results: ActivityWriteBackResult[] = [];
  const written: { candidateId: string; name: string }[] = [];
  for (const group of current.groups) {
    if (Array.isArray(body.groupIds) && body.groupIds.length && !body.groupIds.map(String).includes(group.id)) continue;
    for (const member of group.members) {
      if (!member.conclusion) {
        results.push({ candidateId: member.candidateId, name: "", ok: false, message: "还没给出面试结论，已跳过。" });
        continue;
      }
      let target: Candidate;
      try {
        target = loadCandidate(member.candidateId);
      } catch {
        results.push({ candidateId: member.candidateId, name: "", ok: false, message: "找不到这份候选人档案。" });
        continue;
      }
      const score = memberScore(criteriaScore(group.teamCriteria, group.teamScores), criteriaScore(member.criteria, member.scores), current.teamWeight);
      const summary = [
        `${MARKER}${current.name} · ${group.name}`,
        `统一考核标准 ${score.teamScore === null ? "未评分" : score.teamScore}｜个人考核标准 ${score.individualScore === null ? "未评分" : score.individualScore}｜综合 ${score.totalScore === null ? "未评分" : score.totalScore}`,
        group.teamComment ? `组级评语：${group.teamComment}` : "",
        member.comment ? `个人评语：${member.comment}` : "",
        `结论：${member.conclusion}`,
      ].filter(Boolean).join("\n");
      // 重复写回时先去掉上一次的自动摘要，保证结果幂等、不会累加。
      const interviews = [...target.interviews];
      const last = interviews.at(-1);
      const reusable = last && last.noticeState !== "cancelled";
      const previousAssessment = (reusable ? last!.assessment : "") || "";
      const cut = previousAssessment.indexOf(MARKER);
      const kept = (cut >= 0 ? previousAssessment.slice(0, cut) : previousAssessment).trim();
      const nextInterview: Interview = reusable
        ? {
            ...last!,
            score: score.totalScore === null ? last!.score : Math.min(100, Math.max(0, Math.round(score.totalScore))),
            passed: member.conclusion === "通过",
            assessment: [kept, summary].filter(Boolean).join("\n\n"),
            status: "已完成",
          }
        : { ...blankInterview(group, current.createdBy), score: score.totalScore === null ? 0 : Math.min(100, Math.max(0, Math.round(score.totalScore))), passed: member.conclusion === "通过", assessment: summary, status: "已完成" };
      try {
        saveCandidate(
          {
            ...target,
            interviews: reusable ? interviews.map((item) => (item.id === last!.id ? nextInterview : item)) : [...interviews, nextInterview],
            // 只有明确「通过」才推进流程；待定和不通过只留记录，最终去向仍由你们决定。
            status: member.conclusion === "通过" && !target.finalDecision ? "待二次评估" : target.status,
          },
          target.revision || 0,
        );
        log(target.id, `${target.name} · 面试活动「${current.name}」写回：${member.conclusion}（综合 ${score.totalScore === null ? "未评分" : score.totalScore}）`, user.name);
        written.push({ candidateId: target.id, name: target.name });
        results.push({ candidateId: target.id, name: target.name, ok: true, message: member.conclusion === "通过" ? "已写回并推进到待二次评估。" : `已写回面试记录（结论：${member.conclusion}，状态不变）。` });
      } catch (error) {
        results.push({ candidateId: member.candidateId, name: target.name, ok: false, message: error instanceof BusinessError ? error.message : "写回失败，请重试。" });
      }
    }
  }
  const next = written.length
    ? saveActivity({ ...activity(current.id), status: "已结束", finalisedAt: new Date().toISOString() }, current.revision)
    : activity(current.id);
  return { activity: next, results, written: written.length, data: adminData(true) };
}
