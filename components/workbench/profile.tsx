"use client";
import { displayDate, displayTime } from "@/lib/dates";
import Link from "next/link";
import { useState } from "react";
import { useStore } from "./store";
import { Avatar, Empty, Status, LevelTag, GroupTag } from "./ui";
import { EvaluationReport } from "./evaluations";
import type { FinalDecision, Group } from "@/types/domain";
import ApplicationDetails from "@/components/intake/application-details";
export default function Profile({ id }: { id: string }) {
  const { data, update, busy } = useStore();
  const c = data.candidates.find((c) => c.id === id);
  const [tab, setTab] = useState("报名资料");
  const [message, setMessage] = useState("");
  const [chosenResult, setChosenResult] = useState<FinalDecision["result"] | null>(null);
  if (!c) return <Empty text="未找到这份档案" />;
  const selectedResult = chosenResult ?? c.finalDecision?.result ?? "待观察";
  const fields = [
    ["姓名", c.name],
    ["性别", c.gender],
    ["学院", c.college],
    ["专业", c.major],
    ["班级", c.className],
    ["学号", c.studentId],
    ["年级", c.grade],
    ["批次", c.recruitmentBatch],
    ["手机", c.phone],
    ["微信", c.wechat],
    ["邮箱", c.email],
    ["QQ", c.qq],
    ["生源地", c.hometown],
  ];
  const answers = [
    ["加入动机", c.motivation],
    ["兴趣方向 / 项目组意向", c.preferredGroups.join(" / ")],
    ["能力", c.skills.join("、")],
    ["经验", c.experience],
    ["AI 工具使用", c.aiTools.join("、")],
    ["AI 探索方向", c.aiExploration],
    ["个人优势", c.strengths.join("；")],
    ["希望获得什么", c.expectations],
    ["每周时间投入", c.weeklyAvailability],
    ["长期参与意愿", c.longTermCommitment],
    ["其他补充", c.additionalNotes],
  ];
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!c) return;
    const f = new FormData(event.currentTarget);
    if (
      !(await update(
        id,
        { managerNotes: String(f.get("notes")) },
        "保存负责人备注",
      ))
    )
      return;
    setMessage("备注已保存到服务器。");
  }
  async function decide(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!c) return;
    const f = new FormData(event.currentTarget);
    const result = String(f.get("result")) as FinalDecision["result"];
    const reason = String(f.get("reason")).trim();
    if (!reason) return;
    const group = result === "已录用" ? String(f.get("group")) as Group : null;
    if (
      !(await update(
        id,
        {
          status: result,
          assignedGroup: group,
          finalDecision: {
            result,
            group,
            reason,
            decidedAt: new Date().toISOString(),
          },
        },
        `负责人决定：${result}${group ? " · " + group : ""}`,
      ))
    )
      return;
    setMessage("当前去向已记录，操作历史已保留。");
  }
  return (
    <>
      <Link href="/admin/candidates" className="muted">
        ← 返回候选人库
      </Link>
      <div className="detail-header spaced">
        <Avatar c={c} />
        <div>
          <h1>
            {c.name}{" "}
            <span className="badge neutral">
              {c.userId
                  ? "已关联学生账号"
                  : "手动录入 · 未关联"}
            </span>
          </h1>
          <p className="muted">
            {c.college} · {c.major} · {c.grade}
          </p>
          <div className="inline spaced">
            <GroupTag group={c.preferredGroups[0]} />
            <Status value={c.status} />
            <LevelTag value={c.recommendedLevel} />
          </div>
        </div>
        <div className="actions">
          <Link className="btn" href={`/admin/reviews/${id}`}>
            AI 评审
          </Link>
          <Link className="btn primary" href={`/admin/interviews/${id}`}>
            {c.interviews.length ? "面试记录" : "安排面试"}
          </Link>
        </div>
      </div>
      <div className="tabs" role="tablist">
        {[
          "报名资料",
          "AI 初评",
          "面试与复评",
          "试任务",
          "备注与决定",
          "操作时间线",
        ].map((t) => (
          <button
            role="tab"
            aria-selected={t === tab}
            className={t === tab ? "active" : ""}
            key={t}
            onClick={() => {
              setTab(t);
              setMessage("");
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === "报名资料" && (
          <div className="stack">
            <section className="panel pad">
              <h3>基本信息</h3>
              <dl className="facts spaced">
                {fields.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value || "未提供"}</dd>
                  </div>
                ))}
              </dl>
            </section>
            <section className="panel pad">
              <ApplicationDetails id={c.id} />
            </section>
            <section className="panel pad">
              <h3>报名表结构化信息</h3>
              <dl className="facts spaced">
                {answers.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value || "未提供"}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        )}
        {tab === "AI 初评" &&
          (c.aiEvaluation ? (
            <EvaluationReport c={c} e={c.aiEvaluation} />
          ) : (
            <Empty text="尚未进行 AI 初评">
              <Link className="btn primary" href={`/admin/reviews/${id}`}>
                开始 AI 评审
              </Link>
            </Empty>
          ))}
        {tab === "面试与复评" && (
          <div className="stack">
            {c.interviews.map((i) => (
              <section className="panel pad prose" key={i.id}>
                <div className="section-line">
                  <h3>
                    {i.scheduledAt.replace("T", " ")} · {i.owner}
                  </h3>
                  <Status value={i.status} />
                </div>
                <p>面试记录：{i.notes || "尚未记录"}</p>
                <p>回答摘要：{i.answers || "尚未记录"}</p>
                <p>负责人评价：{i.assessment || "尚未评价"}</p>
                <p>评分：{i.status === "已完成" ? i.score : "—"} / 100</p>
                <p>补充备注：{i.additionalNotes || "无"}</p>
                <Link className="btn spaced" href={`/admin/interviews/${id}`}>
                  查看 / 编辑面试
                </Link>
              </section>
            ))}
            {!c.interviews.length && <Empty text="还没有面试记录" />}
            {c.evaluations
              .filter((e) => e.kind === "二次评估")
              .map((e) => (
                <EvaluationReport key={e.id} c={c} e={e} />
              ))}
            {c.status === "待二次评估" && (
              <Link href={`/admin/reviews/${id}`} className="btn primary">
                进行二次评估
              </Link>
            )}
          </div>
        )}
        {tab === "试任务" && (
          <div className="stack">
            {c.tasks.map((t) => (
              <section className="panel task-item" key={t.id}>
                <div>
                  <h3>{t.name}</h3>
                  <p>
                    {t.group} · 截止 {t.dueAt}
                  </p>
                  <Status value={t.status} />
                </div>
                <Link className="btn" href={`/admin/tasks/${t.id}`}>
                  查看任务 →
                </Link>
              </section>
            ))}
            {!c.tasks.length && <Empty text="尚未分配试任务" />}
            <Link className="btn" href={`/admin/tasks?candidate=${id}`}>
              前往任务评估
            </Link>
          </div>
        )}
        {tab === "备注与决定" && (
          <div className="two-col">
            <form className="panel pad stack" onSubmit={save}>
              <h3>负责人备注</h3>
              <textarea
                aria-label="负责人备注"
                name="notes"
                defaultValue={c.managerNotes}
              />
              <button disabled={busy} className="btn">
                保存备注
              </button>
            </form>
            <form className="panel pad stack" onSubmit={decide}>
              <h3>去向决定与后续调整</h3>
              {c.finalDecision && (
                <div className="notice">
                  已记录：{c.finalDecision.result}{c.finalDecision.group ? ` · ${c.finalDecision.group}` : ""} · {c.finalDecision.reason}
                </div>
              )}
              <p className="field-note">
                由负责人确认，保存后学生可在申请进度看到去向；理由仅管理员可见。暂未进入项目组可选择“先加入津彩”，后续选择“加入家+项目组”并指定方向即可调整，历史决定保留。
              </p>
              <label>
                决定
                <select
                  name="result"
                  className="block"
                  value={selectedResult}
                  onChange={e => setChosenResult(e.target.value as FinalDecision["result"])}
                >
                  <option>待观察</option>
                  <option value="已录用">加入家+项目组（已录用）</option>
                  <option value="已加入津彩">先加入津彩</option>
                  <option>未通过</option>
                </select>
              </label>
              {selectedResult === "已录用" && <label>
                项目组
                <select
                  name="group"
                  className="block"
                  defaultValue={c.assignedGroup || c.preferredGroups[0]}
                >
                  <option>ETSY</option>
                  <option>Amazon</option>
                  <option>AIGC</option>
                </select>
              </label>}
              {c.decisionHistory && c.decisionHistory.length > 0 && <details><summary>历史去向（{c.decisionHistory.length} 次）</summary><ul>{c.decisionHistory.map((d, i) => <li key={i}>{displayTime(d.decidedAt)} · {d.result}{d.group ? ` · ${d.group}` : ""} · {d.reason}</li>)}</ul></details>}
              <textarea
                aria-label="决定理由"
                name="reason"
                required
                placeholder="请写下决定依据"
                defaultValue={c.finalDecision?.reason || ""}
              />
              <button disabled={busy} className="btn primary">
                确认并记录去向
              </button>
            </form>
          </div>
        )}
        {tab === "操作时间线" && (
          <section className="panel">
            <div className="timeline">
              {data.activities
                .filter((a) => a.candidateId === id)
                .map((a) => (
                  <div className="evidence" key={a.id}>
                    <p>{a.action}</p>
                    <small>
                      {displayTime(a.createdAt)} · {a.actor}
                    </small>
                  </div>
                ))}
              <div className="evidence">
                <p>报名资料录入</p>
                <small>{displayDate(c.createdAt)}</small>
              </div>
            </div>
          </section>
        )}
      </div>
      {message && (
        <p className="success spaced" role="status">
          {message}
        </p>
      )}
    </>
  );
}
