// 面试活动：把「哪一天面试谁」和「当天怎么分组、按什么标准评」装进一个可编辑的容器。
// 注意：这里的「小组」是面试当天的临时分组，与最终的项目组（Candidate.assignedGroup）无关。

/** 一条考核维度。统一考核标准与个人考核标准用同一种结构。 */
export interface CriteriaItem {
  id: string;
  /** 维度名，如「沟通表达」。 */
  name: string;
  /** 权重，0–100 的整数；同一套标准内按权重归一化。 */
  weight: number;
  /** 该项满分，1–100 的整数。 */
  max: number;
  /** 可选的评分说明，帮你回忆起「什么样算几分」。 */
  description?: string;
}

export type Criteria = CriteriaItem[];

export type InterviewMode = "group" | "individual";
export type Conclusion = "" | "通过" | "待定" | "不通过";
export const conclusions: Conclusion[] = ["", "通过", "待定", "不通过"];

export interface GroupMember {
  candidateId: string;
  /** 个人考核标准，默认取活动模板，可单独改。 */
  criteria: Criteria;
  /** 维度 id → 得分。 */
  scores: Record<string, number>;
  comment: string;
  conclusion: Conclusion;
}

export interface InterviewGroup {
  id: string;
  /** 组名，默认「第 N 组」。 */
  name: string;
  mode: InterviewMode;
  /** 该组的面试时间（北京时间字面量 YYYY-MM-DDTHH:mm）。 */
  scheduledAt: string;
  location: string;
  /** 该组的面试官，只有一个。 */
  owner: string;
  /** 逐个单独面时每人占用的分钟数；0 表示不自动排期。 */
  minutesPerHead: number;
  /** 统一考核标准：整组共用一套，打的是团队分。 */
  teamCriteria: Criteria;
  teamScores: Record<string, number>;
  teamComment: string;
  /** 组员，数组顺序就是面试顺序。 */
  members: GroupMember[];
}

export type ActivityStatus = "筹备中" | "进行中" | "已结束";
export const activityStatuses: ActivityStatus[] = ["筹备中", "进行中", "已结束"];

export interface InterviewActivity {
  id: string;
  /** 活动名，如「9.16 晚面试」。 */
  name: string;
  /** 所属招新批次名。 */
  batch: string;
  scheduledAt: string;
  location: string;
  instructions: string;
  /** 综合总分里组级分占的百分比，0–100；个人分占剩下的。 */
  teamWeight: number;
  /** 新建小组时继承的统一考核标准模板。 */
  defaultTeamCriteria: Criteria;
  /** 新组员默认继承的个人考核标准模板。 */
  defaultIndividualCriteria: Criteria;
  /** 参与者池：勾选进活动的人 id。未出现在任何小组成员里即为「未分组」。 */
  participantIds: string[];
  groups: InterviewGroup[];
  status: ActivityStatus;
  /** 完成并写回档案的时间。 */
  finalisedAt?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
}

/** 单个候选人的综合评分结果，服务端与前端共用同一套算法。 */
export interface MemberScore {
  teamScore: number | null;
  individualScore: number | null;
  /** 组级分与个人分按活动权重合成的综合分；缺一边时等于另一边。 */
  totalScore: number | null;
}

export interface ActivitySummary {
  participants: number;
  grouped: number;
  ungrouped: number;
  groups: number;
  /** 已给出结论的人数。 */
  concluded: number;
}

/** 按组发通知的结果，沿用批量通知的返回结构。 */
export interface ActivityNotifyResult {
  groupId: string;
  groupName: string;
  /** 这一组实际发出的时间与地点，便于事后核对发了什么。 */
  scheduledAt: string;
  location: string;
  published: number;
  skipped: number;
  failed: number;
  results: { id: string; name: string; state: string; message: string; scheduledAt: string }[];
}

/** 写回档案的逐人结果。 */
export interface ActivityWriteBackResult {
  candidateId: string;
  name: string;
  ok: boolean;
  message: string;
}
