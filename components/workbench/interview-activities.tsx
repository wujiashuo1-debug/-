"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Candidate } from "@/types/domain";
import type {
  ActivityNotifyResult,
  ActivityWriteBackResult,
  Criteria,
  CriteriaItem,
  InterviewActivity,
  InterviewGroup,
  GroupMember,
} from "@/types/interview-activities";
import { conclusions } from "@/types/interview-activities";
import type { NoticeSession } from "@/types/notifications";
import { criteriaScore, criteriaWeight, formatScore, memberScore } from "@/lib/interviews/scoring";
import { memberSlot, newGroup, newMember } from "@/lib/interviews/factory";
import { notificationRequest } from "@/lib/client/notification-request";
import { useStore } from "./store";
import { Heading, Status, Empty } from "./ui";

const URL_ACT = "/api/admin/interview-activities";
const INTERVIEWABLE = ["AI 初评完成", "待面试", "面试中"];

type Action = "create" | "update" | "delete" | "notify" | "finalise";

export function InterviewActivities() {
  const { data, batch } = useStore();
  const [activities, setActivities] = useState<InterviewActivity[] | null>(null);
  const [name, setName] = useState("");
  const [copyFrom, setCopyFrom] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sessions, setSessions] = useState<NoticeSession[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [sessionBusy, setSessionBusy] = useState(false);
  const [sessionMessage, setSessionMessage] = useState("");

  const load = useCallback(
    () =>
      notificationRequest<{ activities: InterviewActivity[] }>(URL_ACT)
        .then((result) => {
          setActivities(result.activities);
          setError("");
        })
        .catch((e) => setError(e instanceof Error ? e.message : "读取面试活动失败。")),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    setError("");
    try {
      await notificationRequest(URL_ACT, { action: "create", name: name.trim(), batch, copyFrom: copyFrom || undefined });
      setName("");
      setCopyFrom("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "创建失败，请重试。");
    } finally {
      setBusy(false);
    }
  }

  /** 扫描已发布的面试通知，按「时间 + 地点」归并成场次，用于一键建活动。 */
  async function scanSessions() {
    if (sessionBusy) return;
    setSessionBusy(true);
    setError("");
    setSessionMessage("");
    try {
      const result = await notificationRequest<{ sessions: NoticeSession[] }>(URL_ACT, { action: "sessions" });
      setSessions(result.sessions);
      setPicked(new Set(result.sessions.map((s) => s.key)));
      if (!result.sessions.length) setSessionMessage("没有找到已发布的面试通知。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "扫描失败，请重试。");
    } finally {
      setSessionBusy(false);
    }
  }

  async function createFromPicked() {
    if (sessionBusy || !sessions) return;
    const chosen = sessions.filter((s) => picked.has(s.key));
    if (!chosen.length) return;
    setSessionBusy(true);
    setError("");
    try {
      const result = await notificationRequest<{ created: InterviewActivity[] }>(URL_ACT, {
        action: "from-sessions",
        sessions: chosen.map((s) => ({ scheduledAt: s.scheduledAt, location: s.location, instructions: s.instructions, candidateIds: s.candidateIds })),
      });
      setSessions(null);
      setPicked(new Set());
      setSessionMessage(`已建好 ${result.created.length} 个活动：${result.created.map((a) => a.name).join("、")}`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "建活动失败，请重试。");
    } finally {
      setSessionBusy(false);
    }
  }

  const inBatch = useMemo(() => new Set(data.candidates.filter((c) => c.recruitmentBatch === batch).map((c) => c.id)), [data.candidates, batch]);
  return (
    <>
      <Heading eyebrow="ONE EVENING, MANY ROOMS" title="面试活动" description="把「哪天面试谁」和「当天怎么分组、按什么标准评」放在一起管。">
        <span className="muted">当前批次：{batch || "未选择"}</span>
      </Heading>
      <section className="panel pad stack">
        <div className="section-line" style={{ marginTop: 0 }}>
          <div>
            <h2>新建面试活动</h2>
            <p className="muted">例如「9.16 晚面试」。建好后把人拉进来，再随时分组。</p>
          </div>
        </div>
        <form className="inline" style={{ gap: 12, flexWrap: "wrap" }} onSubmit={create}>
          <input aria-label="活动名称" maxLength={100} placeholder="活动名称，例如 9.16 晚面试" value={name} onChange={(e) => setName(e.target.value)} style={{ minWidth: 260 }} />
          {(activities?.length ?? 0) > 0 && (
            <label className="inline" style={{ gap: 8 }}>
              <span className="muted">沿用标准</span>
              <select aria-label="沿用哪个活动的考核标准" value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
                <option value="">用默认标准</option>
                {activities!.map((a) => (
                  <option key={a.id} value={a.id}>复制「{a.name}」的标准</option>
                ))}
              </select>
            </label>
          )}
          <button className="btn primary" type="submit" disabled={busy || !name.trim() || !batch}>
            {busy ? "正在创建…" : "创建活动"}
          </button>
        </form>
        {error && <p className="notice" role="alert">{error}</p>}
      </section>
      <section className="panel pad stack">
        <div className="section-line" style={{ marginTop: 0, flexWrap: "wrap", gap: 12 }}>
          <div>
            <h2>按已通知场次一键建活动</h2>
            <p className="muted">把「面试通知」里已经安排好的场次直接变成面试活动，人员一次带进来，不用逐个勾选。</p>
          </div>
          <div className="inline">
            <button className="btn" onClick={() => void scanSessions()} disabled={sessionBusy}>
              {sessionBusy ? "处理中…" : sessions ? "重新扫描" : "扫描已通知场次"}
            </button>
            {sessions && sessions.length > 0 && (
              <button className="btn primary" onClick={() => void createFromPicked()} disabled={sessionBusy || !picked.size}>
                创建选中的 {picked.size} 个活动
              </button>
            )}
          </div>
        </div>
        {sessionMessage && <p className="notice" role="status">{sessionMessage}</p>}
        {sessions && sessions.length > 0 && (
          <div className="pool-list">
            {sessions.map((s) => (
              <label key={s.key} className={picked.has(s.key) ? "pool-item picked" : "pool-item"}>
                <input
                  type="checkbox"
                  checked={picked.has(s.key)}
                  onChange={() =>
                    setPicked((prev) => {
                      const next = new Set(prev);
                      if (next.has(s.key)) next.delete(s.key);
                      else next.add(s.key);
                      return next;
                    })
                  }
                />
                <span>
                  <b>{s.scheduledAt.replace("T", " ")}{s.location ? ` · ${s.location}` : ""}</b>
                  <small>
                    {s.candidateIds.length} 人：{s.names.slice(0, 12).join("、")}
                    {s.names.length > 12 ? ` 等 ${s.names.length} 人` : ""}
                  </small>
                </span>
              </label>
            ))}
          </div>
        )}
        <p className="field-note">
          一个场次建一个独立活动，名字按时间自动生成（可以改）。建好后再进活动分组、打分。
          <b>建议先建活动、再撤回通知</b>——撤回会删掉通知记录，之后就没办法用它来建活动了。
        </p>
      </section>
      {activities === null ? (
        <p className="loading">正在读取面试活动…</p>
      ) : activities.length === 0 ? (
        <section className="panel">
          <Empty text="还没有面试活动">
            <p className="muted">先建一个活动，再把候选人拉进来。</p>
          </Empty>
        </section>
      ) : (
        <div className="activity-grid">
          {activities.map((a) => {
            const participants = a.participantIds.filter((id) => inBatch.has(id)).length || a.participantIds.length;
            const grouped = a.groups.reduce((sum, g) => sum + g.members.length, 0);
            const concluded = a.groups.reduce((sum, g) => sum + g.members.filter((m) => m.conclusion).length, 0);
            return (
              <section className="panel pad stack" key={a.id}>
                <div className="section-line" style={{ marginTop: 0 }}>
                  <div>
                    <h2>{a.name}</h2>
                    <p className="muted">{a.scheduledAt ? a.scheduledAt.replace("T", " ") : "时间待定"}{a.location ? ` · ${a.location}` : ""}</p>
                  </div>
                  <Status value={a.status} />
                </div>
                <div className="facts">
                  {[
                    ["参与者", participants],
                    ["已分组", grouped],
                    ["小组", a.groups.length],
                    ["已给结论", concluded],
                  ].map(([label, value]) => (
                    <div key={String(label)}>
                      <span>{label}</span>
                      <b>{value}</b>
                    </div>
                  ))}
                </div>
                <Link className="btn primary" href={`/admin/interview-activities/${a.id}`}>进入分组与评分</Link>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

function CriteriaEditor({ label, criteria, onChange }: { label: string; criteria: Criteria; onChange: (next: Criteria) => void }) {
  const total = criteriaWeight(criteria);
  const patch = (id: string, value: Partial<CriteriaItem>) => onChange(criteria.map((item) => (item.id === id ? { ...item, ...value } : item)));
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="inline" style={{ justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
        <strong>{label}</strong>
        <span className="muted" style={{ fontSize: 12 }}>权重合计 {total}（不影响打分，只按比例归一）</span>
      </div>
      {criteria.map((item) => (
        <div className="criteria-row" key={item.id}>
          <input aria-label={`${label}维度名`} maxLength={100} placeholder="维度名，例如 沟通表达" value={item.name} onChange={(e) => patch(item.id, { name: e.target.value })} />
          <label>权重<input aria-label={`${label}权重`} type="number" min={0} max={100} value={item.weight} onChange={(e) => patch(item.id, { weight: Number(e.target.value) })} /></label>
          <label>满分<input aria-label={`${label}满分`} type="number" min={1} max={100} value={item.max} onChange={(e) => patch(item.id, { max: Number(e.target.value) })} /></label>
          <input aria-label={`${label}评分说明`} maxLength={500} placeholder="评分说明（可选）" value={item.description || ""} onChange={(e) => patch(item.id, { description: e.target.value })} />
          <button className="btn small" type="button" onClick={() => onChange(criteria.filter((v) => v.id !== item.id))}>删除</button>
        </div>
      ))}
      <div>
        <button className="btn small" type="button" onClick={() => onChange([...criteria, { id: crypto.randomUUID(), name: "新维度", weight: 20, max: 5 }])}>添加维度</button>
      </div>
    </div>
  );
}

function ScoreInputs({ criteria, scores, onChange }: { criteria: Criteria; scores: Record<string, number>; onChange: (next: Record<string, number>) => void }) {
  if (!criteria.length) return <p className="field-note">还没设置考核标准，先去上面补上维度。</p>;
  return (
    <div className="score-grid">
      {criteria.map((item) => (
        <label key={item.id} title={item.description || undefined}>
          <span>{item.name}<small>{item.weight}% · 满分 {item.max}</small></span>
          <input
            aria-label={item.name}
            type="number"
            min={0}
            max={item.max}
            value={scores[item.id] ?? ""}
            placeholder="—"
            onChange={(e) => {
              const next = { ...scores };
              if (e.target.value === "") delete next[item.id];
              else next[item.id] = Number(e.target.value);
              onChange(next);
            }}
          />
        </label>
      ))}
    </div>
  );
}

export function InterviewActivityDetail({ id }: { id: string }) {
  const { data, batch, refresh } = useStore();
  const router = useRouter();
  const [activity, setActivity] = useState<InterviewActivity | null>(null);
  const [draft, setDraft] = useState<InterviewActivity | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [reports, setReports] = useState<ActivityNotifyResult[] | null>(null);
  const [written, setWritten] = useState<ActivityWriteBackResult[] | null>(null);
  const [search, setSearch] = useState("");
  const [showTemplates, setShowTemplates] = useState(false);

  const load = useCallback(
    () =>
      notificationRequest<{ activity: InterviewActivity }>(`${URL_ACT}?id=${encodeURIComponent(id)}`)
        .then((result) => {
          setActivity(result.activity);
          setDraft(result.activity);
          setError("");
        })
        .catch((e) => setError(e instanceof Error ? e.message : "读取活动失败。")),
    [id],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const candidates = useMemo(() => data.candidates.filter((c) => c.recruitmentBatch === (activity?.batch || batch)), [data.candidates, activity?.batch, batch]);
  const byId = useMemo(() => new Map(candidates.map((c) => [c.id, c])), [candidates]);
  const memberIds = useMemo(() => new Set((draft?.groups || []).flatMap((g) => g.members.map((m) => m.candidateId))), [draft]);
  const pool = useMemo(() => (draft?.participantIds || []).map((pid) => byId.get(pid)).filter((c): c is Candidate => Boolean(c)), [draft, byId]);
  const ungrouped = useMemo(() => pool.filter((c) => !memberIds.has(c.id)), [pool, memberIds]);
  // 加组员时连池子外的一起列出来：没勾进池子的人也能一键加入，省得先进池子再进组两步走。
  const addable = useMemo(
    () => candidates.filter((c) => !memberIds.has(c.id) && (INTERVIEWABLE.includes(c.status) || (draft?.participantIds.includes(c.id) ?? false))),
    [candidates, memberIds, draft],
  );
  /** 已经收到面试通知的人，移出活动不会自动撤回那条通知——需要额外提醒一句。 */
  const hasNotice = (c: Candidate) => {
    const last = c.interviews.at(-1);
    return Boolean(last?.notificationId && last.noticeState === "published");
  };
  const filtered = useMemo(() => {
    const keyword = search.trim();
    const list = candidates.filter((c) => INTERVIEWABLE.includes(c.status) || draft?.participantIds.includes(c.id));
    if (!keyword) return list.slice(0, 80);
    return list.filter((c) => c.name.includes(keyword) || c.college.includes(keyword) || c.major.includes(keyword) || c.studentId.includes(keyword)).slice(0, 80);
  }, [candidates, search, draft]);
  const dirty = Boolean(activity && draft && JSON.stringify({ ...activity, revision: 0, updatedAt: "" }) !== JSON.stringify({ ...draft, revision: 0, updatedAt: "" }));

  // 一律用函数式更新：连续快速操作（比如连点两个「加入」）时，闭包里的旧数组会吃掉前一次改动。
  function patchDraft(patch: Partial<InterviewActivity> | ((current: InterviewActivity) => InterviewActivity)) {
    setDraft((d) => (d ? (typeof patch === "function" ? patch(d) : { ...d, ...patch }) : d));
  }
  function patchGroup(groupId: string, patch: Partial<InterviewGroup> | ((group: InterviewGroup) => InterviewGroup)) {
    setDraft((d) =>
      d ? { ...d, groups: d.groups.map((g) => (g.id === groupId ? (typeof patch === "function" ? patch(g) : { ...g, ...patch }) : g)) } : d,
    );
  }
  function patchMember(groupId: string, candidateId: string, patch: Partial<GroupMember>) {    setDraft((d) =>
      d
        ? {
            ...d,
            groups: d.groups.map((g) => (g.id === groupId ? { ...g, members: g.members.map((m) => (m.candidateId === candidateId ? { ...m, ...patch } : m)) } : g)),
          }
        : d,
    );
  }
  /** 一步到位：没进池子的人先加入活动，再进入这个小组。 */
  function addToGroup(groupId: string, candidateId: string) {
    patchDraft((d) => ({
      ...d,
      participantIds: d.participantIds.includes(candidateId) ? d.participantIds : [...d.participantIds, candidateId],
      groups: d.groups.map((g) => (g.id === groupId ? { ...g, members: [...g.members, newMember(candidateId, d.defaultIndividualCriteria)] } : g)),
    }));
  }
  /** 从活动移除：同时从所在小组摘掉，避免留下孤儿成员。 */
  function removeFromActivity(c: Candidate) {
    if (hasNotice(c) && !window.confirm(`${c.name} 已经收到面试通知。从活动移除不会撤回那条通知，需要的话请另外用「取消面试」发通知。\n\n确认把他从活动里移除？`)) return;
    patchDraft((d) => ({
      ...d,
      participantIds: d.participantIds.filter((v) => v !== c.id),
      groups: d.groups.map((g) => ({ ...g, members: g.members.filter((m) => m.candidateId !== c.id) })),
    }));
  }

  async function send(action: Action, body: Record<string, unknown>) {
    if (busy || !draft) return null;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await notificationRequest<Record<string, unknown>>(URL_ACT, { action, id: draft.id, revision: draft.revision, ...body });
      if (result.activity) {
        setActivity(result.activity as InterviewActivity);
        setDraft(result.activity as InterviewActivity);
      }
      await refresh();
      return result;
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败，请重试。");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!draft) return;
    const result = await send("update", {
      name: draft.name,
      scheduledAt: draft.scheduledAt,
      location: draft.location,
      instructions: draft.instructions,
      teamWeight: draft.teamWeight,
      defaultTeamCriteria: draft.defaultTeamCriteria,
      defaultIndividualCriteria: draft.defaultIndividualCriteria,
      status: draft.status,
      participantIds: draft.participantIds,
      groups: draft.groups,
    });
    if (result) setMessage("已保存。");
  }

  async function notifyAll() {
    const result = await send("notify", {});
    if (result) {
      setReports(result.reports as ActivityNotifyResult[]);
      setWritten(null);
      setMessage("通知已发出，逐组结果见下方。");
    }
  }
  async function notifyOne(groupId: string) {
    const result = await send("notify", { groupIds: [groupId] });
    if (result) {
      setReports(result.reports as ActivityNotifyResult[]);
      setWritten(null);
      setMessage("通知已发出。");
    }
  }
  async function finalise() {
    const result = await send("finalise", {});
    if (result) {
      setWritten((result.results as ActivityWriteBackResult[]) || []);
      setReports(null);
      setMessage(`已写回 ${result.written} 位候选人的档案。`);
    }
  }
  async function remove() {
    if (!draft || !window.confirm(`删除面试活动「${draft.name}」？已写回档案的评分不会受影响。`)) return;
    const result = await send("delete", {});
    if (result) router.push("/admin/interview-activities");
  }

  if (error && !draft) return <Empty text="读取失败"><p className="muted">{error}</p></Empty>;
  if (!draft) return <p className="loading">正在读取面试活动…</p>;

  const rows = draft.groups.flatMap((group) =>
    group.members.map((member) => ({ group, member, name: byId.get(member.candidateId)?.name || member.candidateId, score: memberScore(criteriaScore(group.teamCriteria, group.teamScores), criteriaScore(member.criteria, member.scores), draft.teamWeight) })),
  );

  return (
    <>
      <Heading eyebrow="ONE EVENING, MANY ROOMS" title={draft.name} description="先把人拉进池子，再分组、排期、按标准打分。">
        <button className="btn" onClick={() => void load()} disabled={busy}>重新载入</button>
        <button className="btn primary" onClick={() => void save()} disabled={busy || !dirty}>{busy ? "处理中…" : dirty ? "保存修改" : "已保存"}</button>
      </Heading>

      <section className="panel pad stack">
        <div className="section-line" style={{ marginTop: 0, flexWrap: "wrap", gap: 12 }}>
          <div>
            <h3 style={{ margin: 0 }}>活动信息 · {draft.status}</h3>
            <p className="muted">时间地点填在这里作为默认值；每个小组还可以各自覆盖。</p>
          </div>
          <div className="inline">
            <button className="btn small" onClick={notifyAll} disabled={busy || !draft.groups.length}>按组发通知</button>
            <button className="btn small primary" onClick={finalise} disabled={busy}>完成并写回档案</button>
            <button className="btn small danger" onClick={remove} disabled={busy}>删除活动</button>
          </div>
        </div>
        <div className="form-grid">
          <label>活动名称<input maxLength={100} value={draft.name} onChange={(e) => patchDraft({ name: e.target.value })} /></label>
          <label>活动状态<select value={draft.status} onChange={(e) => patchDraft({ status: e.target.value as InterviewActivity["status"] })}>{["筹备中", "进行中", "已结束"].map((s) => <option key={s}>{s}</option>)}</select></label>
          <label>默认面试时间（北京时间）<input type="datetime-local" value={draft.scheduledAt} onChange={(e) => patchDraft({ scheduledAt: e.target.value })} /></label>
          <label>默认面试地点<input maxLength={300} value={draft.location} onChange={(e) => patchDraft({ location: e.target.value })} /></label>
          <label>组级分权重（%，综合分里团队占多少）<input type="number" min={0} max={100} value={draft.teamWeight} onChange={(e) => patchDraft({ teamWeight: Number(e.target.value) })} /></label>
          <label className="full">到场说明<textarea maxLength={2000} value={draft.instructions} onChange={(e) => patchDraft({ instructions: e.target.value })} /></label>
        </div>
        <div>
          <button className="btn small" onClick={() => setShowTemplates((v) => !v)}>{showTemplates ? "收起标准模板" : "编辑默认考核标准模板"}</button>
          <p className="field-note">模板只用于「新建小组 / 加入组员」时的初始值，改模板不会动已建好的组和个人。</p>
        </div>
        {showTemplates && (
          <div className="two-col">
            <section className="panel pad"><CriteriaEditor label="统一考核标准模板（团队）" criteria={draft.defaultTeamCriteria} onChange={(v) => patchDraft({ defaultTeamCriteria: v })} /></section>
            <section className="panel pad"><CriteriaEditor label="个人考核标准模板" criteria={draft.defaultIndividualCriteria} onChange={(v) => patchDraft({ defaultIndividualCriteria: v })} /></section>
          </div>
        )}
      </section>

      <section className="panel pad stack">
        <div className="section-line" style={{ marginTop: 0, flexWrap: "wrap", gap: 12 }}>
          <div>
            <h3 style={{ margin: 0 }}>参与者池 · 已选 {draft.participantIds.length} 人</h3>
            <p className="muted">未分组 {ungrouped.length} 人。勾选＝加入本活动，取消勾选＝从活动移除（同时退出所在小组）。</p>
          </div>
          <input className="search" aria-label="搜索候选人" placeholder="搜索姓名 / 学院 / 专业 / 学号" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {ungrouped.length > 0 && (
          <p className="notice">还没分组：{ungrouped.map((c) => c.name).join("、")}</p>
        )}
        <div className="pool-list">
          {filtered.map((c) => {
            const included = draft.participantIds.includes(c.id);
            const assigned = memberIds.has(c.id);
            return (
              <label key={c.id} className={included ? "pool-item picked" : "pool-item"}>
                <input
                  type="checkbox"
                  checked={included}
                  onChange={() => {
                    if (included) removeFromActivity(c);
                    else patchDraft((d) => ({ ...d, participantIds: [...d.participantIds, c.id] }));
                  }}
                />
                <span>
                  <b>{c.name}</b>
                  <small>{c.college} · {c.major} · {c.grade}</small>
                </span>
                {assigned && <Status value="已分组" />}
              </label>
            );
          })}
          {!filtered.length && <p className="field-note">没有匹配的候选人。搜索框清空可以看到本批次待面试的人。</p>}
        </div>
      </section>

      <div className="section-line">
        <div>
          <h2>面试小组 · {draft.groups.length} 组</h2>
          <p className="muted">一组一个人也行，一组很多人也行。同一个人只能在一个组里。</p>
        </div>
        <button className="btn primary" onClick={() => patchDraft({ groups: [...draft.groups, newGroup(`第 ${draft.groups.length + 1} 组`, draft.defaultTeamCriteria)] })}>新建小组</button>
      </div>

      {!draft.groups.length && <section className="panel"><Empty text="还没有小组" /></section>}

      {draft.groups.map((group, index) => {
        const teamScore = criteriaScore(group.teamCriteria, group.teamScores);
        return (
          <section className="panel pad stack" key={group.id}>
            <div className="section-line" style={{ marginTop: 0, flexWrap: "wrap", gap: 12 }}>
              <div className="inline" style={{ gap: 10 }}>
                <input aria-label="组名" maxLength={100} value={group.name} onChange={(e) => patchGroup(group.id, { name: e.target.value })} style={{ width: 130 }} />
                <select aria-label="面试形式" value={group.mode} onChange={(e) => patchGroup(group.id, { mode: e.target.value as InterviewGroup["mode"] })}>
                  <option value="group">一起群面</option>
                  <option value="individual">逐个单独面</option>
                </select>
                <span className="muted">{group.members.length} 人 · 统一标准 {formatScore(teamScore)}</span>
              </div>
              <div className="inline">
                <button className="btn small" onClick={() => void notifyOne(group.id)} disabled={busy || !group.members.length}>只通知这一组</button>
                <button className="btn small" onClick={() => patchDraft({ groups: draft.groups.filter((g) => g.id !== group.id) })}>删除本组</button>
              </div>
            </div>

            <div className="form-grid">
              <label>本组面试时间<input type="datetime-local" value={group.scheduledAt} onChange={(e) => patchGroup(group.id, { scheduledAt: e.target.value })} /></label>
              <label>本组地点<input maxLength={300} value={group.location} onChange={(e) => patchGroup(group.id, { location: e.target.value })} /></label>
              <label>面试官<input maxLength={100} value={group.owner} onChange={(e) => patchGroup(group.id, { owner: e.target.value })} /></label>
              <label>每人时长（分钟，逐个面时用来排顺序）<input type="number" min={0} max={240} value={group.minutesPerHead} onChange={(e) => patchGroup(group.id, { minutesPerHead: Number(e.target.value) })} /></label>
            </div>

            <div className="two-col">
              <section className="panel pad stack">
                <CriteriaEditor label={`${group.name} · 统一考核标准（团队）`} criteria={group.teamCriteria} onChange={(v) => patchGroup(group.id, { teamCriteria: v })} />
                <div>
                  <strong>组级打分</strong>
                  <ScoreInputs criteria={group.teamCriteria} scores={group.teamScores} onChange={(v) => patchGroup(group.id, { teamScores: v })} />
                </div>
                <label>组级评语<textarea maxLength={5000} value={group.teamComment} onChange={(e) => patchGroup(group.id, { teamComment: e.target.value })} /></label>
              </section>

              <section className="panel pad stack">
                <strong>组员（{group.members.length}）</strong>
                {group.members.map((member, position) => {
                  const score = memberScore(teamScore, criteriaScore(member.criteria, member.scores), draft.teamWeight);
                  const person = byId.get(member.candidateId);
                  return (
                    <div className="member-card" key={member.candidateId}>
                      <div className="inline" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                        <div>
                          <b>{person?.name || member.candidateId}</b>
                          {group.mode === "individual" && <small className="block muted">第 {position + 1} 位 · {memberSlot(group, position).replace("T", " ") || "待排期"}</small>}
                        </div>
                        <div className="inline" style={{ gap: 6 }}>
                          <span className="muted">统一 {formatScore(score.teamScore)} · 个人 {formatScore(score.individualScore)} · 综合 {formatScore(score.totalScore)}</span>
                          <button className="btn small" aria-label="上移" disabled={position === 0} onClick={() => patchGroup(group.id, (g) => { const members = [...g.members]; [members[position - 1], members[position]] = [members[position], members[position - 1]]; return { ...g, members }; })}>↑</button>
                          <button className="btn small" aria-label="下移" disabled={position === group.members.length - 1} onClick={() => patchGroup(group.id, (g) => { const members = [...g.members]; [members[position + 1], members[position]] = [members[position], members[position + 1]]; return { ...g, members }; })}>↓</button>
                          <button className="btn small" onClick={() => patchGroup(group.id, (g) => ({ ...g, members: g.members.filter((m) => m.candidateId !== member.candidateId) }))}>移出</button>
                        </div>
                      </div>
                      <CriteriaEditor label="个人考核标准" criteria={member.criteria} onChange={(v) => patchMember(group.id, member.candidateId, { criteria: v })} />
                      <div>
                        <strong>个人打分</strong>
                        <ScoreInputs criteria={member.criteria} scores={member.scores} onChange={(v) => patchMember(group.id, member.candidateId, { scores: v })} />
                      </div>
                      <div className="form-grid">
                        <label>面试结论<select value={member.conclusion} onChange={(e) => patchMember(group.id, member.candidateId, { conclusion: e.target.value as GroupMember["conclusion"] })}>{conclusions.map((c) => <option key={c || "empty"} value={c}>{c || "还没结论"}</option>)}</select></label>
                        <label>个人评语<input maxLength={5000} value={member.comment} onChange={(e) => patchMember(group.id, member.candidateId, { comment: e.target.value })} /></label>
                      </div>
                    </div>
                  );
                })}
                {!group.members.length && <p className="field-note">这一组还没有人。</p>}
                {addable.length > 0 && (
                  <div>
                    <strong>加人进这一组（{addable.length} 人可选）</strong>
                    <p className="field-note">还没分组的候选人都在这里，点一下就同时加入活动并进入本组。点「移出」只会退出本组，人还留在活动里。</p>
                    <div className="inline" style={{ gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                      {addable.map((c) => (
                        <button key={c.id} className="btn small" onClick={() => addToGroup(group.id, c.id)}>＋ {c.name}</button>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            </div>
            <p className="field-note">第 {index + 1} 组改动后记得点最上方的「保存修改」。</p>
          </section>
        );
      })}

      {rows.length > 0 && (
        <section className="panel pad stack">
          <div className="section-line" style={{ marginTop: 0 }}>
            <div>
              <h2>结果对比 · {rows.length} 人</h2>
              <p className="muted">综合分 = 统一标准 × {draft.teamWeight}% + 个人标准 × {100 - draft.teamWeight}%。未评分的项按「未评分」显示，不折算成 0 分。</p>
            </div>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr><th>小组</th><th>姓名</th><th>统一标准</th><th>个人标准</th><th>综合分</th><th>结论</th></tr>
              </thead>
              <tbody>
                {rows.map(({ group, member, name, score }) => (
                  <tr key={`${group.id}:${member.candidateId}`}>
                    <td>{group.name}</td>
                    <td>{name}</td>
                    <td>{formatScore(score.teamScore)}</td>
                    <td>{formatScore(score.individualScore)}</td>
                    <td><b>{formatScore(score.totalScore)}</b></td>
                    <td>{member.conclusion ? <Status value={member.conclusion} /> : <span className="muted">还没结论</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {reports && (
        <section className="panel pad stack">
          <h3 style={{ margin: 0 }}>按组发通知的结果</h3>
          {reports.map((report) => (
            <div key={report.groupId}>
              <strong>{report.groupName}</strong> · {report.scheduledAt ? report.scheduledAt.replace("T", " ") : "未排期"}{report.location ? ` · ${report.location}` : ""} · 成功 {report.published} · 跳过 {report.skipped} · 失败 {report.failed}
              <ul className="bulk-result">
                {report.results.map((item, index) => (
                  <li key={`${report.groupId}:${index}`}>
                    <span className={`badge ${item.state === "published" ? "green" : item.state === "skipped" ? "yellow" : "red"}`}>{item.state === "published" ? "已发布" : item.state === "skipped" ? "已跳过" : "失败"}</span>
                    <strong>{item.name}</strong>
                    {item.scheduledAt && <span className="muted">{item.scheduledAt.replace("T", " ")}</span>}
                    <span>{item.message}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {written && (
        <section className="panel pad stack">
          <h3 style={{ margin: 0 }}>写回档案的结果</h3>
          <ul className="bulk-result">
            {written.map((item) => (
              <li key={item.candidateId}>
                <span className={`badge ${item.ok ? "green" : "yellow"}`}>{item.ok ? "已写回" : "已跳过"}</span>
                <strong>{item.name || "—"}</strong>
                <span>{item.message}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {message && <p className="notice" role="status">{message}</p>}
      {error && <p className="notice" role="alert">{error}</p>}
    </>
  );
}
