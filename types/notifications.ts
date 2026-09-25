export interface InterviewNotice {
  id: string;
  candidateId: string;
  interviewId: string;
  version: number;
  title: string;
  batch: string;
  scheduledAt: string;
  location: string;
  instructions: string;
  state: "published" | "cancelled";
  publishedAt: string;
  readAt: string | null;
}

/** 批量通知里每位候选人的处理结果。skipped 表示按规则主动跳过，不是失败。 */
export type BatchNoticeState = "published" | "skipped" | "failed";

export interface BatchNoticeResult {
  id: string;
  name: string;
  state: BatchNoticeState;
  message: string;
  /** 该候选人本次实际生效的面试时间（取消时为空），便于后台逐行核对。 */
  scheduledAt: string;
}

export interface BatchNoticeSummary {
  published: number;
  skipped: number;
  failed: number;
}

export interface BatchNoticeResponse {
  results: BatchNoticeResult[];
  summary: BatchNoticeSummary;
}

/** 从已发布的面试通知里归并出来的一个「场次」：同一时间 + 同一地点的一批人。 */
export interface NoticeSession {
  /** 时间 + 地点，用作去重与前端选择的 key。 */
  key: string;
  scheduledAt: string;
  location: string;
  instructions: string;
  candidateIds: string[];
  names: string[];
}
