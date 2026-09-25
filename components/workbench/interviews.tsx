"use client";
import InterviewPublisher from "@/components/notifications/interview-publisher";
import InterviewBatchPublisher, { prepareBatch, type BatchRequest } from "@/components/notifications/interview-batch-publisher";
import { clientId } from "@/lib/client-id";
import Link from "next/link";
import { useState } from "react";
import { useStore } from "./store";
import { Heading, Status, Empty } from "./ui";
import type { Candidate, Interview } from "@/types/domain";

/** 已完成的面试不能再改期或取消，勾选框对这些人置灰，避免整批失败。 */
const locked = (c: Candidate) => c.interviews.at(-1)?.status === "已完成";

export function Interviews() {
  const { data, batch } = useStore();
  const [tab, setTab] = useState("待面试");
  const candidates = data.candidates.filter(
    (c) =>
      c.recruitmentBatch === batch &&
      (tab === "已完成"
        ? c.interviews.some((i) => i.status === "已完成")
        : ["AI 初评完成", "待面试", "面试中"].includes(c.status)),
  );
  return (
    <>
      <Heading
        eyebrow="GOOD QUESTIONS, REAL CONVERSATIONS"
        title="面试中心"
        description="从报名里的一个细节出发，聊聊真实的经历和想法。"
      />
      <div className="tabs">
        {["待面试", "已完成"].map((t) => (
          <button
            key={t}
            className={tab === t ? "active" : ""}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {/* 切换页签或批次时用 key 重置勾选，避免留下已不在列表里的选择。 */}
      <InterviewList key={`${batch}:${tab}`} candidates={candidates} />
    </>
  );
}

function InterviewList({ candidates: cs }: { candidates: Candidate[] }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [request, setRequest] = useState<BatchRequest | null>(null);
  const selectable = cs.filter((c) => !locked(c));
  const allSelected =
    selectable.length > 0 && selectable.every((c) => selected.includes(c.id));
  const selectedCandidates = cs.filter((c) => selected.includes(c.id));
  // 尚未发布通知（或上次通知已取消）的人，是最需要一键通知的对象。
  const pending = selectable.filter((c) => {
    const i = c.interviews.at(-1);
    return !i?.notificationId || i.noticeState === "cancelled";
  });
  function toggle(id: string) {
    setSelected((previous) =>
      previous.includes(id) ? previous.filter((v) => v !== id) : [...previous, id],
    );
  }
  return (
    <>
      {request ? (
        <InterviewBatchPublisher
          request={request}
          onClose={() => setRequest(null)}
          onDone={() => setSelected([])}
        />
      ) : (
        <div className="inline bulk-tools">
          <button
            className="btn small"
            disabled={!pending.length}
            onClick={() => setSelected(pending.map((c) => c.id))}
          >
            选中尚未通知的 {pending.length} 人
          </button>
          {selected.length > 0 && (
            <span className="muted">
              已选 {selected.length} 人
              <button className="btn small primary" onClick={() => setRequest(prepareBatch(selectedCandidates))}>
                批量安排并通知
              </button>
              <button className="btn small" onClick={() => setSelected([])}>
                清除选择
              </button>
            </span>
          )}
        </div>
      )}
      <section className="panel table-scroll">
        <table>
          <thead>
            <tr>
              <th className="select-col">
                <input
                  type="checkbox"
                  aria-label="全选当前列表"
                  checked={allSelected}
                  disabled={!selectable.length}
                  onChange={() => setSelected(allSelected ? [] : selectable.map((c) => c.id))}
                />
              </th>
              <th>候选人</th>
              <th>意向方向</th>
              <th>面试时间</th>
              <th>地点 / 通知</th>
              <th>负责人</th>
              <th>当前状态</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {cs.map((c) => {
              const i = c.interviews.at(-1);
              return (
                <tr key={c.id}>
                  <td className="select-col">
                    <input
                      type="checkbox"
                      aria-label={`选择${c.name}`}
                      checked={selected.includes(c.id)}
                      disabled={locked(c)}
                      title={locked(c) ? "面试已完成，不能再改期或取消" : undefined}
                      onChange={() => toggle(c.id)}
                    />
                  </td>
                  <td>{c.name}</td>
                  <td>{c.preferredGroups[0]}</td>
                  <td>{i?.scheduledAt.replace("T", " ") || "尚未安排"}</td>
                  <td>{i?.location || "未填写"} · {i?.noticeState === "cancelled" ? "已取消" : i?.notificationId ? "已发布" : "未发布"}</td>
                  <td>{i?.owner || "待指定"}</td>
                  <td>
                    <Status value={i?.status || c.status} />
                  </td>
                  <td>
                    <Link href={`/admin/interviews/${c.id}`} className="btn">
                      {i ? "进入面试" : "安排面试"}
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!cs.length && <Empty text="暂无待面试候选人" />}
      </section>
    </>
  );
}
export function InterviewDetail({ id }: { id: string }) {
  const { data, update, busy } = useStore();
  const c = data.candidates.find((c) => c.id === id);
  const [message, setMessage] = useState("");
  if (!c) return <Empty text="未找到候选人" />;
  const interview = c.interviews.at(-1);
  const editable = ["AI 初评完成", "待面试", "面试中", "待二次评估", "已加入津彩"].includes(
    c.status,
  );
  const completed = interview?.status === "已完成";
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!c) return;
    const f = new FormData(event.currentTarget);
    const complete =
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
      "complete";
    const value = (s: string) => String(f.get(s) || "").trim();
    if (
      complete &&
      (!value("notes") || !value("answers") || !value("assessment"))
    ) {
      setMessage("完成面试前，请补充面试记录、回答摘要和负责人评价。");
      return;
    }
    const next: Interview = {
      ...interview,
      id: interview?.id || clientId(),
      scheduledAt: value("scheduledAt"),
      owner: value("owner"),
      status: complete || completed ? "已完成" : "待面试",
      notes: value("notes"),
      answers: value("answers"),
      assessment: value("assessment"),
      score: Number(f.get("score")),
      additionalNotes: value("additionalNotes"),
      passed: complete || completed ? f.get("passed") === "yes" : false,
    };
    if (
      !(await update(
        id,
        {
          interviews: interview
            ? c.interviews.map((i) => (i.id === interview.id ? next : i))
            : [...c.interviews, next],
          status: c.finalDecision ? c.status : complete ? "待二次评估" : completed ? c.status : "待面试",
        },
        complete ? "完成面试，等待二次评估" : "保存面试记录",
      ))
    )
      return;
    setMessage(
      complete
        ? "面试已完成，可前往 AI 评审进行二次评估。"
        : "面试草稿已保存；如需通知学生，请在上方面试通知中预览并发布。",
    );
  }
  return (
    <>
      <Heading
        eyebrow="LISTEN TO THEIR STORY"
        title={`${c.name} · 面试`}
        description="追问过程而非只听结论，记录事实并保留判断依据。"
      >
        <Link className="btn" href={`/admin/candidates/${id}`}>
          完整档案
        </Link>
        {c.status === "待二次评估" && (
          <Link href={`/admin/reviews/${id}`} className="btn primary">
            AI 二次评估
          </Link>
        )}
      </Heading>
      <InterviewPublisher key={`${c.id}:${c.revision}`} candidate={c} />
      <div className="two-col spaced">
        <section className="panel pad prose">
          <h3>个性化面试问题</h3>
          <ul>
            {c.interviewQuestions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
          <h3 className="spaced">需要验证</h3>
          <ul>
            {c.verificationNeeded.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
          <p className="notice spaced">
            候选人的陈述请记录为回答；作品和实际过程核验后，再补充你的判断。
          </p>
        </section>
        <form key={`${interview?.id}:${interview?.scheduledAt}:${interview?.owner}`} onSubmit={save} className="panel pad stack">
          <h3>{editable ? "面试记录" : "面试记录（当前阶段只读）"}</h3>
          <fieldset
            disabled={!editable || busy}
            className="stack"
            style={{ border: 0, padding: 0 }}
          >
            <div className="form-grid">
              <label>
                面试时间
                <input
                  type="datetime-local"
                  name="scheduledAt"
                  required
                  readOnly={Boolean(interview?.notificationId)}
                  defaultValue={interview?.scheduledAt || ""}
                />
              </label>
              <label>
                负责人
                <input
                  name="owner"
                  required
                  readOnly={Boolean(interview?.notificationId)}
                  defaultValue={interview?.owner || ""}
                />
              </label>
            </div>
            {[
              ["notes", "面试记录", interview?.notes],
              ["answers", "候选人回答摘要", interview?.answers],
              ["assessment", "负责人评价", interview?.assessment],
              ["additionalNotes", "补充备注", interview?.additionalNotes],
            ].map(([name, label, value]) => (
              <label key={name}>
                {label}
                <textarea name={name} defaultValue={value || ""} />
              </label>
            ))}
            <div className="form-grid">
              <label>
                负责人评分（0–100）
                <input
                  type="number"
                  name="score"
                  min={0}
                  max={100}
                  required
                  defaultValue={interview?.score || 0}
                />
              </label>
              <label>
                面试结论
                <select
                  name="passed"
                  defaultValue={interview?.passed ? "yes" : "no"}
                >
                  <option value="no">待验证 / 未通过</option>
                  <option value="yes">通过面试</option>
                </select>
              </label>
            </div>
            <div className="actions">
              <button className="btn" name="intent" value="save">
                保存后台草稿
              </button>
              {!completed && (
                <button className="btn primary" name="intent" value="complete">
                  完成面试
                </button>
              )}
            </div>
          </fieldset>
          {!editable && (
            <p className="field-note">
              先完成 AI
              初评，或查看已有的后续评审与任务。已进入后续阶段的面试记录保留只读。
            </p>
          )}
        </form>
      </div>
      {message && (
        <p className="notice spaced" role="status">
          {message}
        </p>
      )}
    </>
  );
}
