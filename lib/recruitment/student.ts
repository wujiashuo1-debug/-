import "server-only";
import { confirmApplication } from "@/lib/intake/service";
import type { User } from "@/types/auth";
import type { StudentWorkspace, StudentTask } from "@/types/student";
import { BusinessError } from "./http";
import {
  batches,
  candidates,
  transaction,
  log,
  saveCandidate,
} from "./repository";
export function studentWorkspace(user: User): StudentWorkspace {
  return {
    batches: batches(),
    applications: candidates(user.id).map((c) => ({
      id: c.id,
      revision: c.revision || 0,
      batch: c.recruitmentBatch,
      name: c.name,
      college: c.college,
      major: c.major,
      grade: c.grade,
      preferredGroups: c.preferredGroups,
      motivation: c.motivation,
      experience: c.experience,
      weeklyAvailability: c.weeklyAvailability,
      status: c.status,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      interviews: c.interviews.filter(i => i.notificationId && i.noticeState === "published").map((i) => ({
        scheduledAt: i.scheduledAt,
        location: i.location || "",
        owner: i.owner,
        status: i.status,
      })),
      tasks: c.tasks.map(
        (t): StudentTask => ({
          canEdit:
            ["未开始", "进行中"].includes(t.status) &&
            !["已录用", "未通过", "待观察"].includes(c.status),
          id: t.id,
          candidateId: c.id,
          revision: c.revision || 0,
          batch: c.recruitmentBatch,
          name: t.name,
          group: t.group,
          description:
            t.description ||
            `围绕“${t.name}”提交可复核的成果，说明目标、来源、过程与复盘。`,
          publishedAt: t.publishedAt,
          dueAt: t.dueAt,
          status: t.status,
          result: t.result,
          links: t.links || [],
          submittedAt: t.submittedAt || "",
          returnReason: t.returnReason || "",
          assessment: t.status === "已完成" ? t.assessment : "",
          submissions: t.submissions || [],
        }),
      ),
      decision: c.finalDecision
        ? { result: c.finalDecision.result, group: c.finalDecision.group }
        : null,
    })),
  };
}
function text(
  body: Record<string, unknown>,
  key: string,
  max = 3000,
  required = false,
) {
  const value = typeof body[key] === "string" ? body[key].trim() : "";
  if ((required && !value) || value.length > max)
    throw new BusinessError(
      `请填写有效的${({ college: "学院", major: "专业", motivation: "加入动机", experience: "实际经历", studentId: "学号", className: "班级", longTermCommitment: "长期参与意愿" } as Record<string, string>)[key] || key}。`,
    );
  return value;
}
export function apply(user: User, body: Record<string, unknown>) {
  const fields: Record<string,string> = {};
  for(const key of ["college","major","className","studentId","phone","wechat","grade","motivation","skills","aiExploration","strengths","expectations","weeklyAvailability","longTermCommitment","additionalNotes"]) fields[key]=text(body,key,6000);
  fields.name=user.name;fields.email=user.email;fields.groups=text(body,"group");fields.otherExperience=text(body,"experience",6000);fields.otherTools=text(body,"aiTools");
  confirmApplication(user,{fields,batchId:body.batchId,submissionKey:typeof body.submissionKey === "string"?body.submissionKey:crypto.randomUUID()});
  return studentWorkspace(user);
}
export function submitTask(
  user: User,
  id: string,
  body: Record<string, unknown>,
) {
  return transaction(() => {
    const c = candidates(user.id).find((c) => c.tasks.some((t) => t.id === id));
    if (!c) throw new BusinessError("未找到可操作的任务。", 404);
    if (body.revision !== c.revision)
      throw new BusinessError(
        "任务已有更新，请刷新后再提交。你的输入仍保留在页面中。",
        409,
      );
    const task = c.tasks.find((t) => t.id === id)!;
    if (
      !["未开始", "进行中"].includes(task.status) ||
      ["已录用", "未通过", "待观察"].includes(c.status)
    )
      throw new BusinessError("当前任务不能修改，请联系负责人。", 409);
    if (body.action !== "draft" && body.action !== "submit")
      throw new BusinessError("无效的任务操作。");
    const result = text(body, "result", 12000);
    if (body.action === "submit" && !result)
      throw new BusinessError("请填写完成说明后再提交。");
    if (!Array.isArray(body.links) || body.links.length > 5)
      throw new BusinessError("最多填写 5 个作品链接。");
    const links = body.links.map((link) => {
      if (typeof link !== "string" || link.length > 2000)
        throw new BusinessError("作品链接格式不正确。");
      try {
        const url = new URL(link);
        if (
          !["http:", "https:"].includes(url.protocol) ||
          url.username ||
          url.password
        )
          throw new Error();
        return url.href;
      } catch {
        throw new BusinessError("作品链接仅支持完整的 http 或 https 地址。");
      }
    });
    const submitted = body.action === "submit";
    const time = new Date().toISOString();
    const next = {
      ...task,
      result,
      links,
      status: submitted ? ("已提交" as const) : ("进行中" as const),
      submittedAt: submitted ? time : task.submittedAt,
      submissions: submitted
        ? [...(task.submissions || []), { result, links, submittedAt: time }]
        : task.submissions,
    };
    saveCandidate(
      { ...c, tasks: c.tasks.map((t) => (t.id === id ? next : t)) },
      c.revision || 0,
    );
    log(
      c.id,
      `${c.name} · ${submitted ? "提交试任务" : "保存任务草稿"}：${task.name}`,
      user.name,
    );
    return studentWorkspace(user);
  });
}
