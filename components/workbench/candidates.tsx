"use client";
import { displayDate } from "@/lib/dates";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { groups } from "@/data/groups";
import { statuses, type Candidate, type Group } from "@/types/domain";
import { useStore } from "./store";
import {
  Heading,
  CandidateTable,
  Avatar,
  GroupTag,
  LevelTag,
  Status,
  Empty,
} from "./ui";
export function Candidates() {
  const { data, batch } = useStore();
  const params = useSearchParams();
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [notice, setNotice] = useState("");
  function filter(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    router.replace(`/admin/candidates?${next}`, { scroll: false });
  }
  const query = params.get("q") || "";
  const view = params.get("view") || "table";
  const currentBatch = params.get("batch") || batch;
  const cs = data.candidates.filter(
    (c) =>
      (currentBatch === "全部批次" || c.recruitmentBatch === currentBatch) &&
      [c.name, c.college, c.major, c.motivation, c.experience, ...c.skills]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      [
        "college",
        "major",
        "grade",
        "recommendedLevel",
        "status",
        "weeklyAvailability",
      ].every(
        (key) =>
          !params.get(key) ||
          String(c[key as keyof Candidate]) === params.get(key),
      ) &&
      (!params.get("group") ||
        c.preferredGroups.includes(params.get("group") as Group)),
  );
  function toggle(id: string) {
    setNotice("");
    if (selected.includes(id)) setSelected(selected.filter((i) => i !== id));
    else if (selected.length < 4) setSelected([...selected, id]);
    else setNotice("最多对比 4 位候选人，请先取消一位。");
  }
  return (
    <>
      <Heading
        eyebrow="PEOPLE, NOT JUST PROFILES"
        title="候选人库"
        description="把每一份报名，变成一段可以持续了解的故事。"
      >
        <Link href="/admin/candidates/new" className="btn primary">
          ＋ 新增候选人
        </Link>
      </Heading>
      <div className="filters">
        <input
          className="search"
          aria-label="搜索候选人"
          placeholder="搜索姓名、学院、专业、技能或关键词…"
          value={query}
          onChange={(e) => filter("q", e.target.value)}
        />
        <select
          aria-label="筛选批次"
          value={currentBatch}
          onChange={(e) => filter("batch", e.target.value)}
        >
          <option>全部批次</option>
          {data.batches.map((b) => (
            <option key={b.id}>{b.name}</option>
          ))}
        </select>
        <select
          aria-label="筛选项目组"
          value={params.get("group") || ""}
          onChange={(e) => filter("group", e.target.value)}
        >
          <option value="">全部项目组</option>
          {groups.map((g) => (
            <option key={g.id}>{g.id}</option>
          ))}
        </select>
        <button className="btn" onClick={() => setExpanded(!expanded)}>
          {expanded ? "收起筛选" : "更多筛选"}
        </button>
      </div>
      {expanded && (
        <div className="filters">
          {[
            ["college", "学院"],
            ["major", "专业"],
            ["grade", "年级"],
            ["recommendedLevel", "AI 等级"],
            ["status", "当前状态"],
            ["weeklyAvailability", "时间投入"],
          ].map(([key, label]) => (
            <select
              key={key}
              aria-label={`筛选${label}`}
              value={params.get(key) || ""}
              onChange={(e) => filter(key, e.target.value)}
            >
              <option value="">全部{label}</option>
              {(key === "status"
                ? [...statuses]
                : [
                    ...new Set(
                      data.candidates
                        .map((c) => String(c[key as keyof Candidate] || ""))
                        .filter(Boolean),
                    ),
                  ]
              ).map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          ))}
          <button
            className="btn"
            onClick={() => router.replace("/admin/candidates")}
          >
            清空筛选
          </button>
        </div>
      )}
      <div className="section-line">
        <span className="muted">
          共 {cs.length} 位候选人 · 选择 2–4 人进行对比
        </span>
        <div className="actions">
          <button
            className={`btn ${view === "table" ? "primary" : ""}`}
            onClick={() => filter("view", "table")}
          >
            表格
          </button>
          <button
            className={`btn ${view === "cards" ? "primary" : ""}`}
            onClick={() => filter("view", "cards")}
          >
            卡片
          </button>
        </div>
      </div>
      {view === "table" ? (
        <section className="panel">
          <CandidateTable
            candidates={cs}
            selected={selected}
            onSelect={toggle}
          />
        </section>
      ) : (
        <div className="candidate-grid">
          {cs.map((c) => (
            <section className="panel candidate-card" key={c.id}>
              <div className="card-meta">
                <GroupTag group={c.preferredGroups[0]} />
                <input
                  aria-label={`对比${c.name}`}
                  type="checkbox"
                  checked={selected.includes(c.id)}
                  onChange={() => toggle(c.id)}
                />
              </div>
              <Link className="person" href={`/admin/candidates/${c.id}`}>
                <Avatar c={c} />
                <div>
                  <b>{c.name} ↗</b>
                  <small>
                    {c.college} · {c.major} · {c.grade}
                  </small>
                </div>
              </Link>
              <div className="inline">
                <LevelTag value={c.recommendedLevel} />
                <Status value={c.status} />
              </div>
              <p>
                推荐方向：{c.aiEvaluation?.recommendedGroup || "待评审"} ·{" "}
                {c.growthPotential}
              </p>
              <p className="card-meta">
                {c.weeklyAvailability}
                <span>{displayDate(c.createdAt)}</span>
              </p>
            </section>
          ))}
          {!cs.length && <Empty />}
        </div>
      )}
      {notice && (
        <p className="alert-text" role="alert">
          {notice}
        </p>
      )}
      {selected.length > 0 && (
        <div className="compare-dock">
          <span>已选择 {selected.length} / 4 人</span>
          <div className="actions">
            <button className="btn" onClick={() => setSelected([])}>
              清空
            </button>
            <button
              className="btn primary"
              disabled={selected.length < 2}
              onClick={() =>
                router.push(`/admin/compare?ids=${selected.join(",")}`)
              }
            >
              开始对比 →
            </button>
          </div>
        </div>
      )}
    </>
  );
}
