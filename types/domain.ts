export const statuses = [
  "已录入",
  "待 AI 评审",
  "AI 初评完成",
  "待面试",
  "面试中",
  "待二次评估",
  "待试任务",
  "试任务中",
  "待最终决定",
  "已录用",
  "已加入津彩",
  "待观察",
  "未通过",
] as const;
export type CandidateStatus = (typeof statuses)[number];
export type Group = "ETSY" | "Amazon" | "AIGC";
export type Level = "A" | "B" | "C" | "D";
export interface RecruitmentBatch {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
}
export interface ProjectGroup {
  id: Group;
  description: string;
  role: string;
  tasks: string[];
}
export interface OriginalFile {
  name: string;
  size: number;
  type: string;
  storageKey: string | null;
}
export interface EvidenceItem {
  kind: "填报信息" | "自我描述" | "AI 推断";
  text: string;
  source: string;
  verified: boolean;
}
export interface Evaluation {
  id: string;
  kind: "初评" | "二次评估" | "任务评价";
  summary: string;
  level: Level;
  score: number;
  confidence: "高" | "中" | "低";
  evidence: EvidenceItem[];
  recommendedGroup: Group;
  secondaryGroup: Group;
  role: string;
  createdAt: string;
  mock?: boolean;
  provider?: string;
  model?: string;
  requestId?: string;
  analysis?: import("./ai").ReviewAnalysis;
}
export interface Interview {
  location?: string;
  instructions?: string;
  notificationId?: string;
  noticeState?: "published" | "cancelled";
  id: string;
  scheduledAt: string;
  owner: string;
  status: "待面试" | "已完成";
  notes: string;
  answers: string;
  assessment: string;
  score: number;
  additionalNotes: string;
  passed: boolean;
}
export interface TaskSubmission {
  result: string;
  links: string[];
  submittedAt: string;
}
export interface Task {
  description?: string;
  links?: string[];
  submittedAt?: string;
  submissions?: TaskSubmission[];
  returnReason?: string;
  id: string;
  name: string;
  group: Group;
  publishedAt: string;
  dueAt: string;
  status: "未开始" | "进行中" | "已提交" | "已完成";
  result: string;
  assessment: string;
  aiAssessment: string;
}
export interface ActivityLog {
  id: string;
  candidateId: string;
  action: string;
  createdAt: string;
  actor: string;
}
export interface FinalDecision {
  result: "已录用" | "已加入津彩" | "待观察" | "未通过";
  reason: string;
  group: Group | null;
  decidedAt: string;
}
export interface Candidate {
  source?: "student_form" | "student_upload" | "admin_upload" | "manual_entry" | "student_web_form" | "student_docx_upload" | "admin_docx_upload" | "admin_manual";
  recruitmentBatchId?: string;
  applicationData?: import("@/lib/application-fields").ApplicationFields;
  submissionState?: "submitted";
  confirmedBy?: string;
  confirmedAt?: string;
  userId?: string;
  isDemo?: boolean;
  revision?: number;
  id: string;
  personId: string;
  name: string;
  gender: string;
  college: string;
  major: string;
  className: string;
  studentId: string;
  phone: string;
  wechat: string;
  email: string;
  qq: string;
  hometown: string;
  grade: string;
  recruitmentBatch: string;
  preferredGroups: Group[];
  assignedGroup: Group | null;
  skills: string[];
  experience: string;
  aiTools: string[];
  aiExploration: string;
  motivation: string;
  strengths: string[];
  expectations: string;
  weeklyAvailability: string;
  longTermCommitment: string;
  additionalNotes: string;
  originalFile: OriginalFile | null;
  parsedText: string;
  aiEvaluation: Evaluation | null;
  evaluations: Evaluation[];
  recommendedLevel: Level | null;
  overallScore: number | null;
  projectMatch: Record<Group, number>;
  growthPotential: string;
  evidenceStrength: string;
  risks: string[];
  verificationNeeded: string[];
  interviewQuestions: string[];
  recommendedTasks: string[];
  interviews: Interview[];
  tasks: Task[];
  managerNotes: string;
  finalDecision: FinalDecision | null;
  decisionHistory?: FinalDecision[];
  status: CandidateStatus;
  createdAt: string;
  updatedAt: string;
}
export interface AppData {
  version: 1;
  candidates: Candidate[];
  batches: RecruitmentBatch[];
  activities: ActivityLog[];
}
