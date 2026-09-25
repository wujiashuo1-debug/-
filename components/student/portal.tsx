"use client";
import Link from "next/link";
import RecruitmentPath from "@/components/brand/recruitment-path";
import Welcome from "@/components/brand/welcome";
import { useState, useEffect } from "react";
import type { StudentWorkspace, StudentApplication } from "@/types/student";
import { Heading, Status, GroupTag, Empty } from "@/components/workbench/ui";
import { displayTime } from "@/lib/dates";
import { TaskForm } from "./forms";
import IntakeForm from "@/components/intake/intake-form";
import ApplicationDetails from "@/components/intake/application-details";
const stages = ["提交报名", "初步评审", "面试沟通", "试任务", "去向确认"];
function stage(c: StudentApplication) {
  if (c.decision) return 4;
  if (["待试任务", "试任务中", "待最终决定"].includes(c.status)) return 3;
  if (["待面试", "面试中", "待二次评估"].includes(c.status)) return 2;
  if (c.status === "AI 初评完成") return 1;
  return 0;
}
export default function StudentPortal({
  view,
  id,
  name,
}: {
  view: "home" | "apply" | "progress" | "tasks" | "task";
  id?: string;
  name: string;
}) {
  const [data, setData] = useState<StudentWorkspace | null>(null),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  async function refresh() {
    try {
      const r = await fetch("/api/student/workspace", { cache: "no-cache" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setData(d);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "暂时无法读取记录。");
    }
  }
  useEffect(() => {
    let active = true, pending = false;
    async function load() {
      if (pending) return;
      pending = true;
      try {
        const r = await fetch("/api/student/workspace", { cache: "no-cache", signal: AbortSignal.timeout(20000) });
        const value = await r.json();
        if (!r.ok) throw new Error(value.error);
        if (active) { setData(value); setError(""); }
      } catch (e) { if (active) setError(e instanceof Error ? e.message : "无法读取服务器记录。"); }
      finally { pending = false; }
    }
    void load();
    const visible = () => { if (document.visibilityState === "visible") void load(); };
    const interval = ["home", "progress", "tasks"].includes(view) ? setInterval(visible, 15000) : null;
    document.addEventListener("visibilitychange", visible);
    return () => { active = false; if (interval) clearInterval(interval); document.removeEventListener("visibilitychange", visible); };
  }, [view]);
  async function save(url: string, body: Record<string, unknown>) {
    if (busy) return false;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setData(d);
      setMessage(
        body.action === "draft"
          ? "草稿已保存到服务器。"
          : body.action === "submit"
            ? "成果已提交，负责人可以查看了。"
            : "报名已提交。",
      );
      return true;
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "保存失败，请重试。输入内容仍保留在当前页面。",
      );
      return false;
    } finally {
      setBusy(false);
    }
  }
  const tasks = data?.applications.flatMap((c) => c.tasks) || [];
  const current = tasks.find((t) => t.id === id);
  return (
    <>
      <Heading
        eyebrow="YOUR NEXT CHAPTER STARTS HERE"
        title={
          view === "home"
            ? `${name}，很高兴与你同行。`
            : view === "apply"
              ? "在线报名"
              : view === "progress"
                ? "申请进度"
                : view === "tasks"
                  ? "我的任务"
                  : current?.name || "任务详情"
        }
        description={
          view === "home"
            ? "从一次尝试开始，一步步走向真实的团队协作。"
            : "这里展示与你当前账号关联的报名和任务。"
        }
      >
        <button disabled={busy} className="btn" onClick={() => void refresh()}>
          刷新记录
        </button>
      </Heading>
      {error && (
        <p role="alert" className="notice spaced">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="success spaced">
          {message}
        </p>
      )}
      {!data && !error && <p role="status">正在读取你的资料…</p>}
      {data && (
        <div className="spaced">
          {view === "home" && (
            <>
              <Welcome student />
              <RecruitmentPath />
              <div className="summary-stat">
                <Link className="panel pad" href="/student/progress">
                  <h2>{data.applications.length}</h2>
                  <p>已提交申请 →</p>
                </Link>
                <Link className="panel pad" href="/student/tasks">
                  <h2>
                    {
                      tasks.filter((t) =>
                        ["未开始", "进行中"].includes(t.status),
                      ).length
                    }
                  </h2>
                  <p>待完成任务 →</p>
                </Link>
                <Link className="panel pad" href="/student/tasks">
                  <h2>{tasks.filter((t) => t.status === "已完成").length}</h2>
                  <p>已有反馈 →</p>
                </Link>
              </div>
              <section className="insight">
                <div className="insight-symbol">✧</div>
                <div>
                  <h2>每一步都算数</h2>
                  <p>
                    认真讲述你的经历，尝试完成一个小任务。负责人会结合报名、面试和实际成果继续了解你。
                  </p>
                  <Link className="btn primary spaced" href="/student/apply">
                    填写报名资料
                  </Link>
                </div>
              </section>
              {data.applications.length > 0 && (
                <Progress applications={data.applications} />
              )}
            </>
          )}
          {view === "apply" && (
            <IntakeForm role="student" />
          )}
          {view === "progress" && <Progress applications={data.applications} />}{" "}
          {view === "tasks" && (
            <div className="task-list">
              {tasks.map((t) => (
                <section className="panel task-item" key={t.id}>
                  <div>
                    <h2>{t.name}</h2>
                    <p>
                      {t.batch} · 截止 {t.dueAt}
                    </p>
                    <div className="inline spaced">
                      <GroupTag group={t.group} />
                      <Status value={t.status} />
                      {t.returnReason && t.status === "进行中" && (
                        <span className="badge yellow">请按反馈修改</span>
                      )}
                    </div>
                  </div>
                  <Link className="btn primary" href={`/student/tasks/${t.id}`}>
                    {t.status === "已完成" ? "查看反馈" : "查看 / 完成任务"} →
                  </Link>
                </section>
              ))}
              {!tasks.length && (
                <Empty text="还没有分配给你的任务">
                  <Link className="btn" href="/student/progress">
                    查看申请进度
                  </Link>
                </Empty>
              )}
            </div>
          )}
          {view === "task" &&
            (current ? (
              <TaskForm
                key={`${current.id}:${current.revision}`}
                task={current}
                busy={busy}
                onSave={(body) =>
                  save(`/api/student/tasks/${current.id}`, body)
                }
              />
            ) : (
              <Empty text="未找到你的任务">
                <Link className="btn" href="/student/tasks">
                  返回我的任务
                </Link>
              </Empty>
            ))}
        </div>
      )}
    </>
  );
}
function Progress({ applications }: { applications: StudentApplication[] }) {
  return (
    <div className="stack">
      <RecruitmentPath />
      {!applications.length && (
        <Empty text="你还没有提交报名">
          <Link className="btn primary" href="/student/apply">
            开始报名
          </Link>
        </Empty>
      )}
      {applications.map((c) => (
        <section key={c.id} className="panel pad">
          <div className="section-line" style={{ marginTop: 0 }}>
            <h2>{c.batch}</h2>
            <Status value={c.status} />
          </div>
          {!c.decision && <ol className="student-steps">
            {stages.map((s, i) => (
              <li key={s} className={i <= stage(c) ? "reached" : ""}>
                <span>{i + 1}</span>
                {s}
              </li>
            ))}
          </ol>}
          <p className="muted spaced">
            报名方向：{c.preferredGroups.join(" / ")} · 提交于{" "}
            {displayTime(c.createdAt)}
          </p>
          {c.decision && (
            <div className="notice spaced">
              当前去向：{c.decision.result === "已录用" ? "已加入家+项目组" : c.decision.result}
              {c.decision.result === "已录用"
                ? ` · ${c.decision.group} 项目组`
                : ""}
              {c.decision.result === "已加入津彩" ? "。欢迎加入津彩！你目前暂未进入家+项目组，可先参与活动与实践；后续结合个人意愿、参与表现和项目需求，再讨论进入项目组的机会。" : "。如有疑问，请联系负责人。"}
            </div>
          )}
          {c.interviews.map((i, index) => (
            <p className="notice spaced" key={index}>
              面试安排：{i.scheduledAt.replace("T", " ")}（北京时间） · 地点：{i.location || "请查看通知"} · 负责人：{i.owner} ·{" "}
              {i.status}
            </p>
          ))}
          {c.tasks.length > 0 && (
            <Link className="btn spaced" href="/student/tasks">
              查看本次任务与反馈（{c.tasks.length}） →
            </Link>
          )}
          <details className="spaced">
            <summary>查看已提交的报名信息</summary>
            <dl className="facts spaced">
              {[
                ["姓名", c.name],
                ["学院 / 专业", `${c.college} / ${c.major}`],
                ["年级", c.grade],
                ["每周投入", c.weeklyAvailability],
                ["加入动机", c.motivation],
                ["实践经历", c.experience],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </details>
          {["待 AI 评审", "已录入"].includes(c.status) && <p className="notice spaced">报名已提交成功，正在等待负责人初步评审。附件为选填，不上传也不会阻止报名进入评审流程。</p>}
          <ApplicationDetails id={c.id} />
          <p className="field-note spaced">
            最近更新：{displayTime(c.updatedAt)} · 进度由负责人操作后更新。
          </p>
        </section>
      ))}
    </div>
  );
}
