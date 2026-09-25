"use client";
import { clientId } from "@/lib/client-id";
import Link from "next/link";
import { today as localToday } from "@/lib/dates";
import { useSearchParams, useRouter } from "next/navigation";
import { useState } from "react";
import { groups } from "@/data/groups";
import type { Group, Task } from "@/types/domain";
import { useStore } from "./store";
import { Heading, GroupTag, Status, Empty } from "./ui";
export function Tasks() {
  const { data, batch, update, busy } = useStore();
  const params = useSearchParams();
  const router = useRouter();
  const [group, setGroup] = useState<Group>("ETSY");
  const [show, setShow] = useState(Boolean(params.get("candidate")));
  const [message, setMessage] = useState("");
  const cs = data.candidates.filter((c) => c.recruitmentBatch === batch);
  const tasks = cs.flatMap((c) => c.tasks.map((t) => ({ c, t })));
  const eligible = cs.filter((c) =>
    ["待试任务", "试任务中", "已加入津彩"].includes(c.status),
  );
  async function assign(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const c = eligible.find((c) => c.id === f.get("candidate"));
    if (!c) return;
    const dueAt = String(f.get("due"));
    const today = localToday();
    if (dueAt < today) {
      setMessage("截止日期不能早于今天。");
      return;
    }
    const t: Task = {
      id: clientId(),
      name: String(f.get("name")),
      description: String(f.get("description")),
      group,
      publishedAt: today,
      dueAt,
      status: "未开始",
      result: "",
      assessment: "",
      aiAssessment: "",
    };
    if (
      !(await update(
        c.id,
        { tasks: [...c.tasks, t], status: "试任务中" },
        `分配试任务：${t.name}`,
      ))
    )
      return;
    router.push(`/admin/tasks/${t.id}`);
  }
  return (
    <>
      <Heading
        eyebrow="LEARN BY MAKING"
        title="任务评估"
        description="用一个真实的小任务，看见思考、行动与迭代。"
      >
        <button className="btn primary" onClick={() => setShow(!show)}>
          ＋ 分配试任务
        </button>
      </Heading>
      {show && (
        <form
          onSubmit={assign}
          className="panel pad stack"
          style={{ marginBottom: 22 }}
        >
          <h3>分配试任务</h3>
          <div className="form-grid">
            <label>
              候选人
              <select
                name="candidate"
                required
                defaultValue={params.get("candidate") || ""}
              >
                <option value="">选择待试任务候选人</option>
                {eligible.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              项目组
              <select
                value={group}
                onChange={(e) => setGroup(e.target.value as Group)}
              >
                {groups.map((g) => (
                  <option key={g.id}>{g.id}</option>
                ))}
              </select>
            </label>
            <label>
              任务名称
              <select name="name" key={group}>
                {groups
                  .find((g) => g.id === group)!
                  .tasks.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
              </select>
            </label>
            <label>
              截止日期
              <input type="date" name="due" required min={localToday()} />
            </label>
          </div>
          <label className="block spaced">
            任务要求（学生可见）
            <textarea
              name="description"
              required
              maxLength={5000}
              defaultValue="请提交目标、参考来源、操作过程和个人复盘。标注 AI 参与的环节。"
            />
          </label>
          <p className="field-note">
            请先完成候选人的二次评估，再分配任务。任务需包含参考来源、个人过程与复盘。
          </p>
          <button className="btn primary" disabled={!eligible.length || busy}>
            确认分配
          </button>
          {message && <p role="alert">{message}</p>}
        </form>
      )}
      <div className="task-list">
        {tasks.map(({ c, t }) => (
          <section className="panel task-item" key={t.id}>
            <div>
              <h3>{t.name}</h3>
              <p>
                {c.name} · 发布 {t.publishedAt} · 截止 {t.dueAt}
              </p>
              <div className="inline spaced">
                <GroupTag group={t.group} />
                <Status value={t.status} />
                {t.status !== "已完成" && t.dueAt < localToday() && (
                  <Status value="逾期" />
                )}
              </div>
              <p>
                {t.result
                  ? `结果：${t.result.slice(0, 65)}`
                  : "等待候选人开展任务"}
              </p>
            </div>
            <Link href={`/admin/tasks/${t.id}`} className="btn">
              查看任务 →
            </Link>
          </section>
        ))}
      </div>
      {!tasks.length && <Empty text="暂无任务" />}
    </>
  );
}
export function TaskDetail({ id }: { id: string }) {
  const { data, update, busy } = useStore();
  const c = data.candidates.find((c) => c.tasks.some((t) => t.id === id));
  const t = c?.tasks.find((t) => t.id === id);
  const [message, setMessage] = useState("");
  if (!c || !t) return <Empty text="未找到任务" />;
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!c || !t) return;
    const f = new FormData(event.currentTarget);
    const intent = (event.nativeEvent as SubmitEvent).submitter?.getAttribute(
      "value",
    );
    const result = c.userId ? t.result : String(f.get("result")).trim(),
      assessment = String(f.get("assessment")).trim(),
      returnReason = String(f.get("returnReason") || "").trim();
    if (["submit", "complete"].includes(intent || "") && !result) {
      setMessage("请先提交任务结果。");
      return;
    }
    if (intent === "complete" && !assessment) {
      setMessage("请填写负责人评价。");
      return;
    }
    if (intent === "return" && !returnReason) {
      setMessage("请填写退回修改的原因。");
      return;
    }
    const next: Task = {
      ...t,
      result,
      assessment,
      returnReason: intent === "return" ? returnReason : t.returnReason,
      status:
        intent === "complete"
          ? "已完成"
          : intent === "submit"
            ? "已提交"
            : intent === "return"
              ? "进行中"
              : t.status === "未开始"
                ? "进行中"
                : t.status,
      aiAssessment: "",
    };
    if (
      !(await update(
        c.id,
        { tasks: c.tasks.map((v) => (v.id === id ? next : v)) },
        intent === "return"
          ? `退回修改：${t.name}`
          : `任务${next.status}：${t.name}`,
      ))
    )
      return;
    setMessage(
      intent === "return"
        ? "已退回，学生可以修改后再次提交。"
        : intent === "complete"
          ? "评价已保存，学生现在可以看到负责人反馈。"
          : "任务记录已保存。",
    );
  }
  return (
    <>
      <Heading
        eyebrow="FROM IDEAS TO SOMETHING REAL"
        title={t.name}
        description={`${c.name} · ${t.group} · 截止 ${t.dueAt}`}
      >
        <Link className="btn" href={`/admin/candidates/${c.id}`}>
          候选人档案
        </Link>
        <Status value={t.status} />
      </Heading>
      <div className="two-col">
        <section className="panel pad prose">
          <h3>任务要求</h3>
          <p>
            {t.description ||
              `围绕“${t.name}”提交可复核的成果，说明目标、来源、过程与复盘。`}
          </p>
          <p>发布时间：{t.publishedAt}</p>
          <p>截止时间：{t.dueAt}</p>
          {t.submittedAt && (
            <p>提交时间：{new Date(t.submittedAt).toLocaleString("zh-CN")}</p>
          )}
          <h3 className="spaced">作品链接</h3>
          {t.links?.length ? (
            t.links.map((link) => (
              <p key={link}>
                <a
                  href={link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-link"
                >
                  {link}
                </a>
              </p>
            ))
          ) : (
            <p>尚未提供作品链接</p>
          )}
          {!!t.submissions?.length && (
            <details className="spaced">
              <summary>历史提交（{t.submissions.length} 次）</summary>
              {t.submissions.map((s, i) => (
                <div className="evidence" key={i}>
                  <small>{s.submittedAt}</small>
                  <p>{s.result}</p>
                  {s.links.map((link) => (
                    <p key={link}>{link}</p>
                  ))}
                </div>
              ))}
            </details>
          )}

        </section>
        <form className="panel pad stack" onSubmit={save}>
          <label>
            任务结果 / 提交说明
            <textarea
              name="result"
              defaultValue={t.result}
              readOnly={!!c.userId || t.status === "已完成"}
            />
          </label>
          <label>
            负责人评价（完成评价后学生可见）
            <textarea
              name="assessment"
              defaultValue={t.assessment}
              readOnly={t.status === "已完成"}
            />
          </label>
          {t.status === "已提交" && (
            <label>
              退回修改的原因（学生可见）
              <textarea
                name="returnReason"
                maxLength={3000}
                placeholder="请给出具体、可执行的修改建议"
              />
            </label>
          )}
          <p className="field-note">
            {c.userId
              ? "该任务由学生本人提交，管理员不能覆盖提交原文。"
              : "该档案未关联学生账号，允许负责人代录。"}{" "}
            · 支持文字与作品链接，暂不上传附件。
          </p>
          {t.status !== "已完成" && (
            <div className="actions">
              {!c.userId && (
                <button disabled={busy} className="btn" value="save">
                  保存进度
                </button>
              )}
              {!c.userId && t.status !== "已提交" && (
                <button disabled={busy} className="btn" value="submit">
                  提交结果
                </button>
              )}
              {t.status === "已提交" && (
                <>
                  <button
                    disabled={busy}
                    className="btn primary"
                    value="complete"
                  >
                    完成评价
                  </button>
                  {c.userId && (
                    <button disabled={busy} className="btn" value="return">
                      退回修改
                    </button>
                  )}
                </>
              )}
            </div>
          )}
          {message && (
            <p className="notice" role="status">
              {message}
            </p>
          )}
        </form>
      </div>
    </>
  );
}
