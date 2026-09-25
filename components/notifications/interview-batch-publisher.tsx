"use client";
import { useMemo, useState } from "react";
import type { Candidate } from "@/types/domain";
import type { BatchNoticeResponse, BatchNoticeResult } from "@/types/notifications";
import { notificationRequest } from "@/lib/client/notification-request";
import { useStore } from "@/components/workbench/store";

const MEMORY_KEY = "jia.interview-batch.v1";
const DEFAULT_INSTRUCTIONS = "请按时到场参加面试，无需在网站提交面试材料。";
const MAX_STAGGER = 240;

type Mode = "publish" | "cancel" | "withdraw";

// 面试时间在表单和数据库里都是不带时区的北京时间字面量，这里按 UTC+8 做纯字面量运算，避免跨时区偏移。
function cstMs(value: string) {
  return Date.parse(value + "+08:00");
}
function cstSlot(daysFromNow: number, hour = 19) {
  const shifted = new Date(Date.now() + 8 * 3600000 + daysFromNow * 86400000);
  return `${shifted.toISOString().slice(0, 10)}T${String(hour).padStart(2, "0")}:00`;
}
/** 把北京时间的字面量整体平移若干分钟，仍返回字面量。 */
function shiftCst(base: string, minutes: number) {
  const ms = cstMs(base);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms + minutes * 60000 + 8 * 3600000).toISOString().slice(0, 16);
}
const pretty = (value: string) => (value ? value.replace("T", " ") : "—");
function clampStagger(value: string) {
  const n = Math.trunc(Number(value) || 0);
  return String(Math.min(Math.max(n, 0), MAX_STAGGER));
}

interface BatchDraft {
  location: string;
  owner: string;
  instructions: string;
  stagger: number;
}
export interface BatchRequest {
  targets: Candidate[];
  /** 常用的面试时段，打开面板时快照一次。 */
  presets: string[];
  draft: BatchDraft;
}

function readDraft(): BatchDraft {
  const fallback: BatchDraft = { location: "", owner: "", instructions: DEFAULT_INSTRUCTIONS, stagger: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(MEMORY_KEY) || "null");
    if (!saved || typeof saved !== "object") return fallback;
    return {
      location: typeof saved.location === "string" ? saved.location : fallback.location,
      owner: typeof saved.owner === "string" ? saved.owner : fallback.owner,
      instructions: typeof saved.instructions === "string" && saved.instructions ? saved.instructions : fallback.instructions,
      stagger: Number.isFinite(saved.stagger) ? Number(clampStagger(String(saved.stagger))) : 0,
    };
  } catch {
    // 本地记忆损坏时忽略，不影响使用。
    return fallback;
  }
}

/**
 * 打开批量面板前调用。会读取当前时钟和 localStorage，
 * 因此只在用户点击时执行，不放在渲染期。
 */
export function prepareBatch(targets: Candidate[]): BatchRequest {
  const presets: string[] = [];
  for (let d = 0; d <= 2; d++) {
    const value = cstSlot(d);
    if (cstMs(value) > Date.now()) presets.push(value);
  }
  // 把本批已有的面试时间也列进来，方便把新人并进已有场次。
  const seen = new Set(presets);
  for (const c of targets) {
    const value = c.interviews.at(-1)?.scheduledAt;
    if (value && !seen.has(value)) {
      seen.add(value);
      presets.push(value);
    }
    if (presets.length >= 6) break;
  }
  return { targets, presets: presets.slice(0, 6), draft: readDraft() };
}

/** 面试中心的批量安排面板：一次给多位候选人发布、取消或静默撤回面试通知。 */
export default function InterviewBatchPublisher({
  request,
  onClose,
  onDone,
}: {
  request: BatchRequest;
  onClose: () => void;
  onDone: () => void;
}) {
  const { targets, presets, draft } = request;
  const { refresh } = useStore();
  const [action, setAction] = useState<Mode>("publish");
  // 默认落在最早的可选时段上，多数情况下确认一次就能发出去。
  const [time, setTime] = useState(presets[0] || "");
  const [location, setLocation] = useState(draft.location);
  const [owner, setOwner] = useState(draft.owner);
  const [instructions, setInstructions] = useState(draft.instructions);
  const [stagger, setStagger] = useState(String(draft.stagger));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [response, setResponse] = useState<BatchNoticeResponse | null>(null);

  const minutes = Math.min(Math.max(Math.trunc(Number(stagger) || 0), 0), MAX_STAGGER);
  const plan = useMemo(
    () => targets.map((c, index) => ({ id: c.id, name: c.name, time: shiftCst(time.trim(), index * minutes) })),
    [targets, time, minutes],
  );

  function validate() {
    if (action === "withdraw") return true;
    if (action === "cancel") {
      if (!instructions.trim()) {
        setError("请在说明里写清取消原因，方便学生了解后续安排。");
        return false;
      }
      return true;
    }
    const value = time.trim();
    if (!value || !shiftCst(value, 0)) {
      setError("请选择有效的面试时间。");
      return false;
    }
    if (cstMs(value) <= Date.now()) {
      setError("面试时间需要晚于当前时间（北京时间）。");
      return false;
    }
    if (!location.trim()) {
      setError("请填写面试地点。");
      return false;
    }
    return true;
  }

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await notificationRequest<BatchNoticeResponse>("/api/admin/interview-notices/batch", {
        action,
        targets: targets.map((c) => ({ id: c.id, revision: c.revision })),
        scheduledAt: action === "withdraw" ? "" : time.trim(),
        location: action === "withdraw" ? "" : location.trim(),
        owner: action === "withdraw" ? "" : owner.trim(),
        instructions: action === "withdraw" ? "" : instructions.trim(),
        staggerMinutes: action === "publish" ? minutes : 0,
      });
      setResponse(result);
      setConfirming(false);
      if (action === "publish") {
        try {
          localStorage.setItem(
            MEMORY_KEY,
            JSON.stringify({ location: location.trim(), owner: owner.trim(), instructions: instructions.trim(), stagger: minutes }),
          );
        } catch {
          // 记不住上次填写的内容也无所谓。
        }
      }
      await refresh();
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "批量通知失败，请稍后重试。");
    } finally {
      setBusy(false);
    }
  }

  const withdrawn = action === "withdraw";
  const heading = withdrawn ? "批量撤回面试通知" : "批量安排面试";
  const failed = response ? response.results.filter((r) => r.state !== "published").length : 0;
  const stateLabel = (state: string) =>
    state === "published" ? (withdrawn ? "已撤回" : "已发布") : state === "skipped" ? "已跳过" : "失败";

  return (
    <section className="panel pad stack bulk-panel" aria-label="批量面试通知">
      <div className="section-line" style={{ marginTop: 0, flexWrap: "wrap", gap: 16 }}>
        <div>
          <h2>{heading} · 已选 {targets.length} 人</h2>
          <p className="muted">
            {response
              ? "本轮已处理完成，核对下方结果后再关闭。"
              : withdrawn
                ? "会删掉这些人的面试通知，学生端看不到原安排，也不会收到任何消息。"
                : "时间、地点和到场说明会同时发给这些人；发布后学生端会收到弹窗提醒。"}
          </p>
        </div>
        <div className="inline">
          <button className="btn" onClick={onClose} disabled={busy}>
            {response ? "完成" : "取消"}
          </button>
        </div>
      </div>

      {response ? (
        <section className="stack" aria-label="批量通知结果">
          <h3>
            {withdrawn ? "撤回结果" : "处理结果"}：{withdrawn ? "成功" : "成功"} {response.summary.published} · 跳过{" "}
            {response.summary.skipped} · 失败 {response.summary.failed}
          </h3>
          <ul className="bulk-result">
            {response.results.map((r: BatchNoticeResult) => (
              <li key={r.id}>
                <span className={`badge ${r.state === "published" ? "green" : r.state === "skipped" ? "yellow" : "red"}`}>
                  {stateLabel(r.state)}
                </span>
                <strong>{r.name || "（未识别的候选人）"}</strong>
                {r.scheduledAt && <span className="muted">{pretty(r.scheduledAt)}</span>}
                <span>{r.message}</span>
              </li>
            ))}
          </ul>
          {failed > 0 && (
            <p className="field-note">
              失败和跳过的人没有被改动，可以重新勾选他们再试一次。若提示「档案已有新修改」，先刷新页面取最新状态。
            </p>
          )}
        </section>
      ) : (
        <>
          <form
            className="stack"
            onChange={() => {
              setConfirming(false);
              setError("");
            }}
            onSubmit={(e) => {
              e.preventDefault();
              setError("");
              if (validate()) setConfirming(true);
            }}
          >
            <fieldset disabled={busy} className="stack" style={{ border: 0, padding: 0, minWidth: 0 }}>
              <div className="inline bulk-choices">
                <label>
                  <input type="radio" name="bulk-notice-action" checked={action === "publish"} onChange={() => setAction("publish")} />
                  发布 / 更新面试安排
                </label>
                <label>
                  <input type="radio" name="bulk-notice-action" checked={action === "cancel"} onChange={() => setAction("cancel")} />
                  取消面试（会通知学生）
                </label>
                <label>
                  <input type="radio" name="bulk-notice-action" checked={action === "withdraw"} onChange={() => setAction("withdraw")} />
                  静默撤回（不通知学生）
                </label>
              </div>

              {action === "publish" && (
                <>
                  <div className="form-grid">
                    <label>
                      面试时间（北京时间）
                      <input type="datetime-local" required value={time} onChange={(e) => setTime(e.target.value)} />
                    </label>
                    <label>
                      面试地点
                      <input required maxLength={300} placeholder="例如：教学楼 A 座 302 室" value={location} onChange={(e) => setLocation(e.target.value)} />
                    </label>
                    <label>
                      面试负责人
                      <input maxLength={100} placeholder="留空则沿用各自原负责人" value={owner} onChange={(e) => setOwner(e.target.value)} />
                    </label>
                    <label>
                      错峰间隔（分钟）
                      <input type="number" min={0} max={MAX_STAGGER} step={5} value={stagger} onChange={(e) => setStagger(clampStagger(e.target.value))} />
                    </label>
                  </div>
                  {presets.length > 0 && (
                    <div className="inline bulk-presets">
                      <span className="muted">常用时段：</span>
                      {presets.map((p) => (
                        <button type="button" key={p} className={p === time ? "btn small active" : "btn small"} onClick={() => setTime(p)}>
                          {pretty(p)}
                        </button>
                      ))}
                    </div>
                  )}
                  <p className="field-note">
                    {minutes > 0
                      ? `按勾选顺序每人依次推迟 ${minutes} 分钟，最后一位安排到 ${pretty(shiftCst(time.trim(), (targets.length - 1) * minutes))}。`
                      : `全部安排在同一个时间：${pretty(time.trim())}。填了错峰间隔就会依次排开。`}
                  </p>
                </>
              )}

              {action === "cancel" && (
                <p className="notice">
                  取消后学生端会收到「面试取消通知」，原安排不再展示。请在下方说明取消原因或后续安排。
                </p>
              )}

              {action === "withdraw" && (
                <p className="notice">
                  <strong>静默撤回和「取消面试」不是一回事。</strong>
                  撤回会直接删掉这些人的面试通知，并清掉他们档案上的通知标记——学生端<b>看不到任何变化</b>，也<b>不会收到任何消息</b>。
                  适合你想推倒重排、不想让学生白紧张一次的情况。撤回后如果再发新通知，学生看到的会是「面试邀请」而不是「安排更新」。
                </p>
              )}

              {action === "cancel" && (
                <label>
                  取消说明
                  <textarea maxLength={2000} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
                </label>
              )}
              {action === "publish" && (
                <label>
                  到场说明
                  <textarea maxLength={2000} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
                </label>
              )}
              <div className="actions">
                <button className="btn primary" type="submit">
                  {withdrawn
                    ? `预览并撤回 ${targets.length} 人的通知`
                    : action === "cancel"
                      ? `预览并取消 ${targets.length} 人的面试`
                      : `预览并通知 ${targets.length} 人`}
                </button>
              </div>
            </fieldset>
          </form>

          {confirming && (
            <section className="notice stack" aria-label="批量通知预览">
              <h3>
                请确认：{withdrawn ? "静默撤回面试通知" : action === "cancel" ? "面试取消通知" : "面试安排通知"} · {targets.length} 人
              </h3>
              {action === "publish" && (
                <p>
                  面试时间：
                  {minutes > 0 ? `自 ${pretty(time.trim())} 起，每人间隔 ${minutes} 分钟` : pretty(time.trim())}
                  （北京时间） · 地点：{location.trim()} · 负责人：{owner.trim() || "沿用各自原负责人"}
                </p>
              )}
              {action === "cancel" && <p>将按每人原有的面试安排发布取消通知。</p>}
              {withdrawn && <p>将删除这些人的面试通知，学生端看不到原安排，也不会收到消息。</p>}
              {action !== "withdraw" && <p className="notification-copy">{instructions}</p>}
              <ol className="bulk-plan">
                {plan.map((p) => (
                  <li key={p.id}>
                    <strong>{p.name}</strong>
                    <span className="muted">
                      {withdrawn ? "撤回原通知" : action === "cancel" ? "取消原安排" : pretty(p.time)}
                    </span>
                  </li>
                ))}
              </ol>
              <div className="actions">
                <button className="btn primary" disabled={busy} onClick={() => void submit()}>
                  {busy ? "正在处理…" : withdrawn ? `确认撤回（${targets.length} 人）` : `确认发布（${targets.length} 人）`}
                </button>
                <button className="btn" disabled={busy} onClick={() => setConfirming(false)}>
                  返回修改
                </button>
              </div>
            </section>
          )}
        </>
      )}

      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
