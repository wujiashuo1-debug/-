"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { AIPanel } from "./ai-panel";
import { BatchReview } from "./batch-review";
import type { Candidate, Evaluation } from "@/types/domain";
import { useStore } from "./store";
import {
  Heading,
  Empty,
  LevelTag,
  GroupTag,
  Bar,
  Badge,
  groupClass,
  Status,
} from "./ui";
export function EvaluationReport({ c: original, e }: { c: Candidate; e: Evaluation }) {
 const c=e.analysis?{...original,...e.analysis,projectMatch:{ETSY:e.analysis.projectMatch.etsy,Amazon:e.analysis.projectMatch.amazon,AIGC:e.analysis.projectMatch.aigc}}:original;
  return (
    <div className="stack">
      <section className="panel pad prose">
        <div className="section-line" style={{ marginTop: 0 }}>
          <div className="inline">
            <LevelTag value={e.level} />
            <Badge tone="purple">{e.kind} · DeepSeek Harness</Badge>
          </div>
          <span className="muted">
            辅助评分 <b className="result-score">{e.score}</b> / 100
          </span>
        </div>
        <p className="field-note">{e.model} · {e.createdAt} · 请求编号：{e.requestId}</p>
        <h3>综合评审意见</h3>
        <p>{e.summary}</p>
        <div className="inline spaced">
          <GroupTag group={e.recommendedGroup} />
          <span>推荐方向：{e.role}</span>
          <Badge>判断置信度：{e.confidence}</Badge>
        </div>
      </section>
      <div className="two-col">
        <section className="panel pad">
          <h3>项目匹配度</h3>
          {Object.entries(c.projectMatch).map(([g, v]) => (
            <Bar key={g} label={g} value={v} tone={groupClass(g)} />
          ))}
          <p className="field-note">
            AI 参考分数不代表已验证能力，请结合具体证据。
          </p>
        </section>
        <section className="panel pad prose">
          <h3>成长潜力与证据</h3>
          <p>成长潜力：{c.growthPotential}</p>
          <p>实际证据强度：{c.evidenceStrength}</p>
          <p>
            次推荐：{e.secondaryGroup}
            。可通过跨方向小任务验证兴趣能否转化为持续行动。
          </p>
        </section>
      </div>
      <section className="panel pad">
        <h3>把信息与判断分开</h3>
        {e.evidence.map((item, i) => (
          <div className="evidence" key={i}>
            <Badge
              tone={
                item.kind === "AI 推断"
                  ? "purple"
                  : item.kind === "自我描述"
                    ? "yellow"
                    : "blue"
              }
            >
              {item.kind}
            </Badge>
            <p>{item.text}</p>
            <small>
              来源：{item.source} · {item.verified ? "已核验" : "尚未核验"}
            </small>
          </div>
        ))}
      </section>
      {e.analysis&&<section className="panel pad prose"><h3>能力与团队适配</h3>{([['学习能力','learningAbility'],['执行潜力','executionPotential'],['团队适配','teamFit'],['时间投入','timeCommitment'],['AI 能力','aiCapability']] as const).map(([label,key])=><p key={key}>{label}：{e.analysis![key]}</p>)}</section>}
      <div className="two-col">
        {[
          ["核心优势", c.strengths],
          ["潜在风险", c.risks],
          ["需要进一步验证", c.verificationNeeded],
          ["个性化面试问题", c.interviewQuestions],
        ].map(([title, list]) => (
          <section className="panel pad prose" key={String(title)}>
            <h3>{title}</h3>
            <ul>
              {(list as string[]).map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <section className="panel pad prose">
        <h3>推荐试任务</h3>
        <p>{c.recommendedTasks.join(" / ")}</p>
        <p>
          要求保留参考来源、操作过程和个人复盘，重点观察独立思考与迭代能力。
        </p>
      </section>
    </div>
  );
}
export function ReviewDetail({ id }: { id: string }) {
  const { data, refresh } = useStore();
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const c = data.candidates.find((c) => c.id === id);
  if (!c) return <Empty text="未找到候选人" />;
  const latest = c.evaluations.at(-1);
  const second = c.status === "待二次评估";
  const canRun = second || !c.aiEvaluation;
  async function run() {
    if (!c) return;
    setBusy(true);setError("");
    try {const r=await fetch(`/api/admin/candidates/${c.id}/evaluate?resultOnly=1`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({revision:c.revision})});const v=await r.json();if(!r.ok)throw new Error(v.error);await refresh();}catch(e){setError(e instanceof Error?e.message:"AI 评审失败，请重试。");}finally{setBusy(false);}
  }
  return (
    <>
      {error && <p className="notice" role="alert">{error}</p>}
      <Heading
        eyebrow="READ BETWEEN THE LINES"
        title={`${c.name} · AI 评审`}
        description="读懂动机，寻找证据，保留需要继续了解的问题。"
      >
        <Link className="btn" href={`/admin/candidates/${id}`}>
          查看完整档案
        </Link>
        {canRun && (
          <button className="btn primary" disabled={busy} onClick={run}>
            {busy ? "正在评审，请稍候…" : second ? "生成二次评估" : "开始 AI 初评"}
          </button>
        )}
      </Heading>
      <div className="notice" style={{ marginBottom: 20 }}>
        由本机 DeepSeek Harness 分析真实资料；AI 只提供参考，最终决定由负责人作出。
      </div>
      {latest ? (
        <EvaluationReport c={c} e={latest} />
      ) : (
        <Empty text="这份报名还没有评审结果" />
      )}
    </>
  );
}
export function Reviews() {
  const { data, batch } = useStore();
  const cs = data.candidates.filter((c) => c.recruitmentBatch === batch);
  return (
    <>
      <Heading
        eyebrow="UNDERSTAND BEFORE YOU DECIDE"
        title="AI 评审"
        description="每一条推荐，都应该有依据；每一处不确定，都值得继续了解。"
      />
      <BatchReview />
      <div className="task-list">
        {[...cs]
          .sort(
            (a, b) =>
              Number(Boolean(a.aiEvaluation)) - Number(Boolean(b.aiEvaluation)),
          )
          .map((c) => (
            <section key={c.id} className="panel task-item">
              <div>
                <h3>
                  {c.name}{" "}
                  <span className="muted"> / {c.preferredGroups[0]}</span>
                </h3>
                <p>{c.motivation}</p>
                <div className="inline spaced">
                  <LevelTag value={c.recommendedLevel} />
                  <Status value={c.status} />
                </div>
              </div>
              <Link className="btn" href={`/admin/reviews/${c.id}`}>
                {c.status === "待二次评估"
                  ? "进行二次评估"
                  : c.aiEvaluation
                    ? "查看评审"
                    : "开始初评"}{" "}
                ↗
              </Link>
            </section>
          ))}
      </div>
      {!cs.length && <Empty text="暂无待评审候选人" />}
    </>
  );
}
export function Compare() {
  const { data } = useStore();
  const params = useSearchParams();
  const ids = [...new Set((params.get("ids") || "").split(","))];
  const cs = ids
    .map((id) => data.candidates.find((c) => c.id === id))
    .filter((c): c is Candidate => !!c);
  if (cs.length < 2 || cs.length > 4)
    return (
      <Empty text="请选择 2–4 位候选人">
        <Link className="btn" href="/admin/candidates">
          前往候选人库
        </Link>
      </Empty>
    );
  const dimensions: [string, (c: Candidate) => React.ReactNode][] = [
    [
      "项目匹配度",
      (c) =>
        Object.entries(c.projectMatch).map(([g, v]) => (
          <p key={g}>
            {g}：{v || "待评估"}
          </p>
        )),
    ],
    ["成长潜力", (c) => c.growthPotential],
    ["行动力", (c) => `${c.experience}；独立贡献待核验`],
    ["经验", (c) => c.experience],
    ["AI 能力", (c) => `${c.aiTools.join("、")}；${c.aiExploration}`],
    ["时间投入", (c) => `${c.weeklyAvailability}；${c.longTermCommitment}`],
    ["团队适配", (c) => `${c.motivation}。协作方式待面试验证。`],
    ["证据强度", (c) => c.evidenceStrength],
    ["风险", (c) => c.risks.join("；")],
    ["推荐等级", (c) => <LevelTag value={c.recommendedLevel} />],
  ];
  return (
    <>
      <Heading
        eyebrow="DIFFERENT STRENGTHS, SHARED POSSIBILITIES"
        title="一起看见各自的长处"
        description={`正在比较 ${cs.map((c) => c.name).join("、")}。`}
      />
      <section className="panel table-scroll">
        <table className="compare-table">
          <thead>
            <tr>
              <th>比较维度</th>
              {cs.map((c) => (
                <th key={c.id}>
                  <Link href={`/admin/candidates/${c.id}`}>{c.name} ↗</Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {dimensions.map(([title, get]) => (
              <tr key={title}>
                <td>{title}</td>
                {cs.map((c) => (
                  <td key={c.id}>{get(c)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <AIPanel kind="compare" candidates={cs} batch={cs[0]?.recruitmentBatch || ""} />
    </>
  );
}
