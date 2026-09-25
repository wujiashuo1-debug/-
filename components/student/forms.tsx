"use client";
import { useState } from "react";
import type { StudentTask } from "@/types/student";
import { today, displayTime } from "@/lib/dates";
export function TaskForm({
  task,
  busy,
  onSave,
}: {
  task: StudentTask;
  busy: boolean;
  onSave: (body: Record<string, unknown>) => Promise<boolean>;
}) {
  const [result, setResult] = useState(task.result),
    [links, setLinks] = useState(task.links.join("\n"));
  const editable = task.canEdit;
  return (
    <div className="two-col">
      <section className="panel pad prose">
        <h2>任务要求</h2>
        <p className="spaced raw-text">{task.description}</p>
        <p>项目组：{task.group}</p>
        <p>截止日期：{task.dueAt}（当天结束）</p>
        <p>发布时间：{task.publishedAt}</p>
        {task.dueAt < today() && task.status !== "已完成" && (
          <p className="notice">
            已超过截止日期，仍可提交，负责人将看到实际提交时间。
          </p>
        )}
        {task.returnReason && (
          <div className="notice spaced">
            <h3>负责人修改建议</h3>
            <p>{task.returnReason}</p>
          </div>
        )}
        {task.assessment && (
          <div className="success spaced">
            <h3>负责人反馈</h3>
            <p>{task.assessment}</p>
          </div>
        )}
      </section>
      <form
        className="panel pad stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const action =
            (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ||
            "draft";
          await onSave({
            action,
            result,
            links: links
              .split("\n")
              .map((s) => s.trim())
              .filter(Boolean),
            revision: task.revision,
          });
        }}
      >
        <h2>我的成果</h2>
        <label>
          完成说明
          <textarea
            aria-label="完成说明"
            value={result}
            onChange={(e) => setResult(e.target.value)}
            maxLength={12000}
            readOnly={!editable || busy}
            placeholder="说明你做了什么、使用了哪些工具、遇到什么问题，以及你的复盘。"
          />
        </label>
        <label>
          作品链接（每行一个，最多 5 个）
          <textarea
            aria-label="作品链接"
            value={links}
            onChange={(e) => setLinks(e.target.value)}
            readOnly={!editable || busy}
            placeholder="https://…"
          />
        </label>
        <p className="field-note">
          支持公开作品页或文档分享链接。请确认负责人有权限打开；暂不上传文件。
        </p>
        {editable ? (
          <div className="actions">
            <button disabled={busy} className="btn" value="draft">
              保存草稿
            </button>
            <button disabled={busy} className="btn primary" value="submit">
              提交成果
            </button>
          </div>
        ) : (
          <p className="notice">
            {task.status === "已完成"
              ? "任务已完成，请查看负责人反馈。"
              : task.status === "已提交" ? "成果已提交，等待负责人评价。退回修改后可再次提交。" : "当前申请已结束，任务不能继续修改。请联系负责人。"}
          </p>
        )}
        {task.submittedAt && (
          <p className="field-note">
            最近提交：{displayTime(task.submittedAt)}
          </p>
        )}
        <details>
          <summary>提交历史（{task.submissions.length} 次）</summary>
          {task.submissions.map((s, i) => (
            <div className="evidence" key={i}>
              <small>{displayTime(s.submittedAt)}</small>
              <p className="raw-text">{s.result}</p>
              {s.links.map((link) => (
                <p key={link}>
                  <a
                    href={link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-link"
                  >
                    打开作品 ↗
                  </a>
                </p>
              ))}
            </div>
          ))}
        </details>
      </form>
    </div>
  );
}
