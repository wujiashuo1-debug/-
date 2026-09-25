import { displayDate } from "@/lib/dates";
import Link from "next/link";
import type { Candidate, Group } from "@/types/domain";
export const groupClass = (g: string) =>
  g === "ETSY" ? "orange" : g === "Amazon" ? "blue" : "purple";
export function Badge({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: string;
}) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
export function Status({ value }: { value: string }) {
  return (
    <Badge
      tone={
        value === "已录用" || value === "已加入津彩" || value === "已完成"
          ? "green"
          : value === "未通过"
            ? "red"
            : value === "待观察"
              ? "yellow"
              : value.includes("评")
                ? "purple"
                : "neutral"
      }
    >
      {value}
    </Badge>
  );
}
export function GroupTag({ group }: { group: Group }) {
  return <Badge tone={groupClass(group)}>{group}</Badge>;
}
export function LevelTag({ value }: { value: string | null }) {
  return (
    <Badge
      tone={
        value === "A"
          ? "green"
          : value === "B"
            ? "blue"
            : value === "C"
              ? "yellow"
              : value === "D"
                ? "red"
                : "neutral"
      }
    >
      {value
        ? `${value} · ${({ A: "重点考虑", B: "建议面试", C: "待观察", D: "匹配较低" } as Record<string, string>)[value]}`
        : "尚未评审"}
    </Badge>
  );
}
export function Avatar({ c }: { c: Candidate }) {
  return (
    <span className={`avatar ${groupClass(c.preferredGroups[0])}`}>
      {c.name.slice(-2)}
    </span>
  );
}
export function Empty({
  text = "暂无候选人",
  children,
}: {
  text?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="empty">
      <span>○</span>
      <h3>{text}</h3>
      <p>等待学生提交报名，或由管理员录入候选人。已有记录时可调整筛选条件。</p>
      {children}
    </div>
  );
}
export function Heading({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="muted">{description}</p>
      </div>
      <div className="actions">{children}</div>
    </div>
  );
}
export function Metric({
  label,
  value,
  note,
}: {
  label: string;
  value: string | number;
  note?: string;
}) {
  return (
    <div className="metric">
      <p>{label}</p>
      <strong>{value}</strong>
      {note && <small>{note}</small>}
    </div>
  );
}
export function CandidateTable({
  candidates,
  selected,
  onSelect,
}: {
  candidates: Candidate[];
  selected?: string[];
  onSelect?: (id: string) => void;
}) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {onSelect && <th>对比</th>}
            <th>候选人</th>
            <th>意向项目组</th>
            <th>AI 推荐</th>
            <th>当前状态</th>
            <th>成长潜力</th>
            <th>录入时间</th>
          </tr>
        </thead>
        <tbody>
          {candidates.map((c) => (
            <tr key={c.id}>
              {onSelect && (
                <td>
                  <input
                    aria-label={`对比${c.name}`}
                    type="checkbox"
                    checked={selected?.includes(c.id)}
                    onChange={() => onSelect(c.id)}
                  />
                </td>
              )}
              <td>
                <Link prefetch={false} className="person" href={`/admin/candidates/${c.id}`}>
                  <Avatar c={c} />
                  <span>
                    <b>
                      {c.name}{" "}
                      {c.userId ? (
                        <Badge tone="green">学生报名</Badge>
                      ) : (
                        <Badge>手动录入</Badge>
                      )}
                    </b>
                    <small>
                      {c.college} · {c.major} · {c.grade}
                    </small>
                  </span>
                </Link>
              </td>
              <td>
                <GroupTag group={c.preferredGroups[0]} />
                <small className="block">
                  推荐：{c.aiEvaluation?.recommendedGroup || "待评审"}
                </small>
              </td>
              <td>
                <LevelTag value={c.recommendedLevel} />
              </td>
              <td>
                <Status value={c.status} />
              </td>
              <td>{c.growthPotential}</td>
              <td className="muted">{displayDate(c.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!candidates.length && <Empty />}
    </div>
  );
}
export function Bar({
  label,
  value,
  max = 100,
  tone = "orange",
  suffix = "%",
}: {
  label: string;
  value: number;
  max?: number;
  tone?: string;
  suffix?: string;
}) {
  return (
    <div className="bar-row">
      <div>
        <span>{label}</span>
        <b>
          {value}
          {suffix}
        </b>
      </div>
      <div className="bar-track">
        <i
          className={tone}
          style={{ width: `${Math.min(100, max ? (value / max) * 100 : 0)}%` }}
        />
      </div>
    </div>
  );
}
