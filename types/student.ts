import type { CandidateStatus, Group, RecruitmentBatch, Task } from "./domain";
export interface StudentTask {
  canEdit: boolean;
  id: string;
  candidateId: string;
  revision: number;
  batch: string;
  name: string;
  group: Group;
  description: string;
  publishedAt: string;
  dueAt: string;
  status: Task["status"];
  result: string;
  links: string[];
  submittedAt: string;
  returnReason: string;
  assessment: string;
  submissions: { result: string; links: string[]; submittedAt: string }[];
}
export interface StudentApplication {
  id: string;
  revision: number;
  batch: string;
  name: string;
  college: string;
  major: string;
  grade: string;
  preferredGroups: Group[];
  motivation: string;
  experience: string;
  weeklyAvailability: string;
  status: CandidateStatus;
  createdAt: string;
  updatedAt: string;
  interviews: { scheduledAt: string; location?: string; owner: string; status: string }[];
  tasks: StudentTask[];
  decision: { result: string; group: Group | null } | null;
}
export interface StudentWorkspace {
  batches: RecruitmentBatch[];
  applications: StudentApplication[];
}
