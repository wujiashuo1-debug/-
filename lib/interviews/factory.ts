import type { Criteria, GroupMember, InterviewGroup } from "@/types/interview-activities";

/** 建一个空白小组。前后端共用，保证新组的结构和服务端期望的一致。 */
export function newGroup(name: string, teamCriteria: Criteria): InterviewGroup {
  return {
    id: crypto.randomUUID(),
    name,
    mode: "group",
    scheduledAt: "",
    location: "",
    owner: "",
    minutesPerHead: 0,
    teamCriteria: teamCriteria.map((item) => ({ ...item })),
    teamScores: {},
    teamComment: "",
    members: [],
  };
}

/** 把一位候选人加入小组时创建的空评分表。 */
export function newMember(candidateId: string, criteria: Criteria): GroupMember {
  return { candidateId, criteria: criteria.map((item) => ({ ...item })), scores: {}, comment: "", conclusion: "" };
}

/** 逐个单独面时，按「每人时长」算出第 index 位成员的时间；没设时长就沿用组的开始时间。 */
export function memberSlot(group: InterviewGroup, index: number) {
  if (!group.scheduledAt) return "";
  if (group.mode !== "individual" || !group.minutesPerHead) return group.scheduledAt;
  const ms = Date.parse(group.scheduledAt + "+08:00");
  if (!Number.isFinite(ms)) return group.scheduledAt;
  return new Date(ms + index * group.minutesPerHead * 60000 + 8 * 3600000).toISOString().slice(0, 16);
}
