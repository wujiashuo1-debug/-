import "server-only";
import type { User } from "@/types/auth";
import type { Candidate, Task, RecruitmentBatch } from "@/types/domain";
import { statuses } from "@/types/domain";
import { confirmApplication } from "@/lib/intake/service";
import { legacyFields } from "@/lib/intake/fields";
import { today } from "@/lib/dates";
import { BusinessError } from "./http";
import {
  businessDb,
  transaction,
  candidate,
  candidates,
  batches,
  saveCandidate,
  adminData,
  log,
} from "./repository";
const groupNames = ["ETSY", "Amazon", "AIGC"];
function assertString(
  value: unknown,
  max: number,
  required = false,
): asserts value is string {
  if (
    typeof value !== "string" ||
    value.length > max ||
    (required && !value.trim())
  )
    throw new BusinessError("提交字段不完整或内容过长。");
}
function validDate(s: unknown) {
  return (
    typeof s === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s
  );
}
function validateTasks(old: Candidate, next: Task[]) {
  if (!Array.isArray(next) || next.length > 100)
    throw new BusinessError("任务列表格式不正确。");
  if (new Set(next.map((t) => t.id)).size !== next.length)
    throw new BusinessError("任务编号不能重复。");
  for (const t of next) {
    assertString(t.id, 100, true);
    assertString(t.name, 200, true);
    assertString(t.result, 12000);
    assertString(t.assessment, 5000);
    assertString(t.aiAssessment, 10000);
    if (
      !groupNames.includes(t.group) ||
      !["未开始", "进行中", "已提交", "已完成"].includes(t.status) ||
      !validDate(t.dueAt)
    )
      throw new BusinessError("任务日期、方向或状态不正确。");
    if (t.description !== undefined) assertString(t.description, 5000, true);
    if (t.returnReason !== undefined) assertString(t.returnReason, 3000);
    const previous = old.tasks.find((v) => v.id === t.id);
    if (!previous) {
      if (!["待试任务", "试任务中", "已加入津彩"].includes(old.status))
        throw new BusinessError("请先完成二次评估，再分配任务。");
      if (
        t.dueAt < today() ||
        t.status !== "未开始" ||
        t.result ||
        t.assessment ||
        t.submittedAt
      )
        throw new BusinessError("新任务应为空白且截止日期不早于今天。");
      if (candidates().some((c) => c.tasks.some((v) => v.id === t.id)))
        throw new BusinessError("任务编号已存在。", 409);
    }
    if (old.userId && previous) {
      if (
        t.result !== previous.result ||
        JSON.stringify(t.links || []) !==
          JSON.stringify(previous.links || []) ||
        t.submittedAt !== previous.submittedAt ||
        JSON.stringify(t.submissions || []) !==
          JSON.stringify(previous.submissions || [])
      )
        throw new BusinessError("学生提交内容不可由管理员覆盖。");
      if (t.status !== previous.status) {
        if (
          previous.status !== "已提交" ||
          !["进行中", "已完成"].includes(t.status)
        )
          throw new BusinessError("请等待学生提交后再评价。");
        if (t.status === "进行中" && !t.returnReason?.trim())
          throw new BusinessError("请填写退回修改的原因。");
        if (t.status === "已完成" && !t.assessment.trim())
          throw new BusinessError("请填写负责人评价。");
      }
    }
  }
  if (old.tasks.some((t) => !next.some((v) => v.id === t.id)))
    throw new BusinessError("不能删除已有任务记录。");
}
const patchKeys = new Set([
  "managerNotes",
  "finalDecision",
  "assignedGroup",
  "status",
  "interviews",
  "tasks",
]);
export function adminMutation(user: User, body: Record<string, unknown>, compact = false) {
  if(body.action === "add") {
    const candidate = body.candidate as Candidate;
    if(!candidate || typeof candidate !== "object") throw new BusinessError("报名格式不正确。");
    const result = confirmApplication(user,{ fields:legacyFields(candidate),batchId:batches().find(batch=>batch.name===candidate.recruitmentBatch)?.id,submissionKey:typeof body.submissionKey === "string"?body.submissionKey:crypto.randomUUID() });
    return {data:adminData(compact),id:result.id};
  }
  return transaction(() => {
    if (body.action === "update") {
      assertString(body.id, 100, true);
      const current = candidate(body.id);
      if (body.revision !== current.revision)
        throw new BusinessError(
          "档案已有新记录，请刷新后重试。不会覆盖学生刚提交的内容。",
          409,
        );
      if (
        !body.patch ||
        typeof body.patch !== "object" ||
        Array.isArray(body.patch)
      )
        throw new BusinessError("修改内容无效。");
      const patch = body.patch as Partial<Candidate>;
      for (const key of Object.keys(patch))
        if (!patchKeys.has(key)) throw new BusinessError("不能修改此字段。");
      if (patch.status && !statuses.includes(patch.status))
        throw new BusinessError("候选人状态无效。");
      if (patch.managerNotes !== undefined)
        assertString(patch.managerNotes, 10000);
      if (
        patch.assignedGroup !== undefined &&
        patch.assignedGroup !== null &&
        !groupNames.includes(patch.assignedGroup)
      )
        throw new BusinessError("项目组无效。");
      if (patch.tasks) validateTasks(current, patch.tasks);
      if (patch.interviews) {
        if (!Array.isArray(patch.interviews) || patch.interviews.length > 30)
          throw new BusinessError("面试记录格式错误。");
        if (new Set(patch.interviews.map(i => i.id)).size !== patch.interviews.length || current.interviews.some(i => i.notificationId && !patch.interviews!.some(next => next.id === i.id))) throw new BusinessError("不能删除已发布通知对应的面试记录或重复面试编号。");
        for (const i of patch.interviews) {
          const previous = current.interviews.find(v => v.id === i.id);
          if (previous?.notificationId && (i.scheduledAt !== previous.scheduledAt || i.owner !== previous.owner || i.location !== previous.location || i.instructions !== previous.instructions)) throw new BusinessError("已发布的时间或地点请通过面试通知更新，确保学生收到改期提醒。");
          if (previous?.noticeState === "cancelled" && i.status === "已完成") throw new BusinessError("本次面试已取消，请重新发布安排后再记录完成。");
          i.notificationId = previous?.notificationId;
          i.noticeState = previous?.noticeState;
          if (i.location !== undefined) assertString(i.location, 300);
          if (i.instructions !== undefined) assertString(i.instructions, 2000);
          assertString(i.id, 100, true);
          assertString(i.owner, 100, true);
          assertString(i.notes, 10000);
          assertString(i.answers, 10000);
          assertString(i.assessment, 10000);
          assertString(i.additionalNotes, 10000);
          if (
            !Number.isFinite(i.score) ||
            i.score < 0 ||
            i.score > 100 ||
            !["待面试", "已完成"].includes(i.status) ||
            !Number.isFinite(Date.parse(i.scheduledAt))
          )
            throw new BusinessError("面试记录内容不正确。");
        }
      }
      if (!patch.finalDecision && (patch.status === "已加入津彩" || (current.finalDecision && patch.assignedGroup !== undefined && patch.assignedGroup !== current.assignedGroup)))
        throw new BusinessError("请通过去向决定确认加入津彩或调整项目组，确保学生端结果同步。");
      if (patch.finalDecision) {
        if (
          !["已录用", "已加入津彩", "待观察", "未通过"].includes(
            patch.finalDecision.result,
          ) ||
          (patch.finalDecision.result === "已录用" && !groupNames.includes(patch.finalDecision.group || ""))
        )
          throw new BusinessError("最终决定无效。");
        assertString(patch.finalDecision.reason, 5000, true);
        patch.finalDecision = { result: patch.finalDecision.result, reason: patch.finalDecision.reason.trim(), group: patch.finalDecision.result === "已录用" ? patch.finalDecision.group : null, decidedAt: new Date().toISOString() };
        patch.decisionHistory = [...(current.decisionHistory || (current.finalDecision ? [current.finalDecision] : [])), patch.finalDecision];
        patch.status = patch.finalDecision.result;
        if (patch.status === "已录用") {
          if (
            current.userId &&
            current.tasks.some((t) => t.status !== "已完成")
          )
            throw new BusinessError("请先完成所有已分配任务的评价。");
          patch.assignedGroup = patch.finalDecision.group;
        } else { patch.assignedGroup = null; }
      }
      if (
        patch.tasks && !patch.finalDecision &&
        !["已录用", "已加入津彩", "未通过", "待观察"].includes(current.status)
      )
        patch.status =
          patch.tasks.length && patch.tasks.every((t) => t.status === "已完成")
            ? "待最终决定"
            : "试任务中";
      if (patch.tasks && current.status === "已加入津彩" && !patch.finalDecision) patch.status = "已加入津彩";
      saveCandidate({ ...current, ...patch }, current.revision || 0);
      const action =
        typeof body.label === "string" ? body.label.slice(0, 200) : "更新档案";
      log(current.id, `${current.name} · ${action}`, user.name);
    } else if (body.action === "batch") {
      const b = body.batch as RecruitmentBatch;
      if (!b) throw new BusinessError("批次信息不完整。");
      assertString(b.name, 100, true);
      if (
        !validDate(b.startsAt) ||
        !validDate(b.endsAt) ||
        b.endsAt < b.startsAt
      )
        throw new BusinessError("批次日期不正确。");
      if (batches().some((v) => v.name === b.name.trim()))
        throw new BusinessError("该批次已经存在。", 409);
      const value = {
        id: crypto.randomUUID(),
        name: b.name.trim(),
        startsAt: b.startsAt,
        endsAt: b.endsAt,
      };
      businessDb()
        .prepare("INSERT INTO recruitment_batches VALUES(?,?,?)")
        .run(value.id, value.name, JSON.stringify(value));
    } else throw new BusinessError("未知操作。");
    return { data: adminData(compact) };
  });
}
