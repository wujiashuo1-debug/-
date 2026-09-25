import { applicationLabels, requiredApplicationFields, type ApplicationFields } from "@/lib/application-fields";
import { createCandidate } from "@/lib/candidate";
import type { Candidate, Group, RecruitmentBatch } from "@/types/domain";
import type { User } from "@/types/auth";
import { BusinessError } from "@/lib/recruitment/http";
export function validateFields(value: unknown): ApplicationFields {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new BusinessError("报名信息格式不正确。");
  const input = value as Record<string, unknown>;
  const fields: ApplicationFields = {};
  for (const [key, label] of Object.entries(applicationLabels)) {
    if (input[key] !== undefined && typeof input[key] !== "string") throw new BusinessError(`${label}格式不正确。`);
    const text = String(input[key] || "").trim();
    const maximum = ["name", "gender", "grade", "studentId", "phone", "wechat", "qq"].includes(key) ? 100 : key === "email" ? 254 : 6000;
    if (text.length > maximum) throw new BusinessError(`${label}内容过长。`);
    if (requiredApplicationFields.has(key) && !text) throw new BusinessError(`请补充${label}。`);
    fields[key] = text;
  }
  const groups = splitChoices(fields.groups);
  if (!groups.length || groups.some(group => !["Amazon", "ETSY", "AIGC"].includes(group))) throw new BusinessError("请选择有效的兴趣项目组。");
  if (fields.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) throw new BusinessError("邮箱格式不正确。");
  if (!fields.motivation && !fields.motivationReasons) throw new BusinessError("请勾选加入动机或补充说明。");
  const links = fields.workLinks.split(/\n/).filter(Boolean);
  if (links.length > 10) throw new BusinessError("作品链接最多 10 个。");
  for (const link of links) {
    try { const url = new URL(link); if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error(); }
    catch { throw new BusinessError("作品链接请填写有效的 http 或 https 地址。"); }
  }
  return fields;
}
export function splitChoices(value: string) { return [...new Set((value || "").split(/[、,，\n]/).map(item => item.trim()).filter(Boolean))]; }
export function legacyFields(candidate: Partial<Candidate>): ApplicationFields {
  return { name: candidate.name || "", gender: candidate.gender || "", college: candidate.college || "", major: candidate.major || "", className: candidate.className || "", studentId: candidate.studentId || "", phone: candidate.phone || "", wechat: candidate.wechat || "", email: candidate.email || "", qq: candidate.qq || "", hometown: candidate.hometown || "", grade: candidate.grade || "", groups: candidate.preferredGroups?.join("、") || "", motivation: candidate.motivation || "", skills: candidate.skills?.join("、") || "", otherExperience: candidate.experience || "", otherTools: candidate.aiTools?.join("、") || "", aiExploration: candidate.aiExploration || "", strengths: candidate.strengths?.join("\n") || "", expectations: candidate.expectations || "", weeklyAvailability: candidate.weeklyAvailability || "", longTermCommitment: candidate.longTermCommitment || "", additionalNotes: candidate.additionalNotes || "", ...candidate.applicationData };
}
export function buildCandidate(fields: ApplicationFields, batch: RecruitmentBatch, user: User, source: Candidate["source"]): Candidate {
  const groups = splitChoices(fields.groups) as Group[];
  const experience = [["跨境电商", "commerceExperience"], ["短视频／内容创作", "contentExperience"], ["AI／设计", "designExperience"], ["其他经历", "otherExperience"]].filter(([, key]) => fields[key]).map(([label, key]) => `${label}：${fields[key]}`).join("\n") || "暂无相关经验";
  const motivation = [fields.motivationReasons, fields.motivation].filter(Boolean).join("\n");
  const candidate = createCandidate(0, [fields.name, fields.college, fields.major, groups[0], "待 AI 评审", "C", motivation, experience]);
  return { ...candidate, ...Object.fromEntries(["name", "gender", "college", "major", "className", "studentId", "phone", "wechat", "email", "qq", "hometown", "grade", "aiExploration", "expectations", "weeklyAvailability", "longTermCommitment", "additionalNotes"].map(key => [key, fields[key] || ""])),
    userId: user.role === "student" ? user.id : undefined, personId: user.role === "student" ? user.id : candidate.id,
    preferredGroups: groups, skills: splitChoices(fields.skills), aiTools: [fields.textTools, fields.imageTools, fields.videoTools, fields.otherTools].filter(Boolean).flatMap(splitChoices), strengths: fields.strengths ? [fields.strengths] : [],
    recruitmentBatchId: batch.id, recruitmentBatch: batch.name, applicationData: fields, source,
    submissionState: "submitted", confirmedBy: user.id, confirmedAt: new Date().toISOString(),
    parsedText: Object.entries(applicationLabels).filter(([key]) => fields[key]).map(([key, label]) => `${label}：${fields[key]}`).join("\n"),
  };
}
