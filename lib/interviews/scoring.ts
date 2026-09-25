import type { Criteria, CriteriaItem, MemberScore } from "@/types/interview-activities";

/** 一条维度的归一化得分：把原始分换算成 0–1。未设满分时按 100 处理。 */
function ratio(item: CriteriaItem, raw: number) {
  const max = Number.isFinite(item.max) && item.max > 0 ? item.max : 100;
  const value = Number.isFinite(raw) ? raw : 0;
  return Math.min(Math.max(value / max, 0), 1);
}

function round1(value: number) {
  return Math.round(value * 10) / 10;
}

/**
 * 按权重把一套标准换算成百分制得分。
 * 只统计「已经打过分」的维度——没打的维度不算 0 分，避免评分过程中分数被稀释；
 * 一个都没打则返回 null，界面上显示为「未评分」。
 */
export function criteriaScore(criteria: Criteria, scores: Record<string, number>): number | null {
  if (!criteria.length) return null;
  let weighted = 0;
  let total = 0;
  for (const item of criteria) {
    const raw = scores[item.id];
    if (!Number.isFinite(raw)) continue;
    const weight = Number.isFinite(item.weight) ? Math.max(item.weight, 0) : 0;
    weighted += weight * ratio(item, raw as number);
    total += weight;
  }
  if (total <= 0) return null;
  return round1((weighted / total) * 100);
}

/** 综合分 = 组级分 × 组权重 + 个人分 × 个人权重（百分比）。缺一边时直接取另一边。 */
export function memberScore(
  teamScore: number | null,
  individualScore: number | null,
  teamWeight: number,
): MemberScore {
  const weight = Math.min(Math.max(Number.isFinite(teamWeight) ? teamWeight : 30, 0), 100);
  let totalScore: number | null = null;
  if (teamScore !== null && individualScore !== null)
    totalScore = round1((teamScore * weight + individualScore * (100 - weight)) / 100);
  else if (teamScore !== null) totalScore = teamScore;
  else if (individualScore !== null) totalScore = individualScore;
  return { teamScore, individualScore, totalScore };
}

/** 一套标准的权重合计，用于提示「权重和不足 100」这类填写疏漏。 */
export function criteriaWeight(criteria: Criteria) {
  return criteria.reduce((sum, item) => sum + (Number.isFinite(item.weight) ? item.weight : 0), 0);
}

/** 统一的分数展示口径：未评分显示「—」，其余保留一位小数。 */
export function formatScore(value: number | null | undefined) {
  return value === null || value === undefined || !Number.isFinite(value) ? "—" : value.toFixed(1);
}
