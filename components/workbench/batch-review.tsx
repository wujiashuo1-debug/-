"use client";
import { useEffect, useRef, useState } from "react";
import type { AppData, Candidate } from "@/types/domain";
import { useStore } from "./store";

const eligible = (c: Candidate, batch: string) =>
  c.recruitmentBatch === batch && !c.isDemo && !c.aiEvaluation &&
  ["已录入", "待 AI 评审"].includes(c.status);
type Result = { id: string; name: string; ok: boolean; message: string };

// Each request uses the existing authenticated, revision-checked evaluation API.
// Never retry automatically: a lost response can still mean a saved assessment.
async function request<T>(url: string, controller: AbortController, init: RequestInit = {}, timeout = 30000): Promise<T> {
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { ...init, cache: "no-store", signal: controller.signal });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw new Error(response.status === 401 ? "登录已过期，请重新登录。" : body?.error || `服务器响应异常（${response.status}），请刷新核对结果后重试。`);
    if (!body) throw new Error("服务器返回内容异常，请刷新核对结果后重试。");
    return body;
  } catch (error) {
    if (controller.signal.aborted) throw new Error("请求中断或超时，请刷新核对是否已保存评审，再重试未完成的人。");
    throw error;
  } finally { clearTimeout(timer); }
}

export function BatchReview() {
  const { data, batch, refresh } = useStore();
  const [running, setRunning] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [total, setTotal] = useState(0);
  const [current, setCurrent] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [message, setMessage] = useState("");
  const [runBatch, setRunBatch] = useState("");
  const locked = useRef(false);
  const stop = useRef(false);
  const mounted = useRef(true);
  const activeRequest = useRef<AbortController | null>(null);
  const refreshRef = useRef(refresh);
  useEffect(() => { refreshRef.current = refresh; }, [refresh]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; stop.current = true; activeRequest.current?.abort(); };
  }, []);
  useEffect(() => {
    if (!running) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [running]);

  async function start() {
    if (locked.current || !batch) return;
    locked.current = true; stop.current = false;
    const selectedBatch = batch;
    setRunning(true); setStopping(false); setTotal(0); setResults([]);
    setRunBatch(selectedBatch); setCurrent(""); setMessage("正在核对服务器上的待初评名单…");
    try {
      const controller = new AbortController(); activeRequest.current = controller;
      const fresh = await request<{ data: AppData }>("/api/admin/workspace?compact=1", controller);
      if (!mounted.current) return;
      const queue = fresh.data.candidates.filter(c => eligible(c, selectedBatch));
      setTotal(queue.length); setMessage(queue.length ? "" : "当前批次没有待初评报名。");
      let finished = 0;
      for (const c of queue) {
        if (stop.current || !mounted.current) break;
        setCurrent(c.name);
        const controller = new AbortController(); activeRequest.current = controller;
        let result: Result;
        try {
          await request(`/api/admin/candidates/${encodeURIComponent(c.id)}/evaluate?resultOnly=1`, controller, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ revision: c.revision }),
          }, 330000);
          result = { id: c.id, name: c.name, ok: true, message: "初评已保存" };
        } catch (error) {
          result = { id: c.id, name: c.name, ok: false, message: error instanceof Error ? error.message : "评审失败，请稍后重试。" };
          // Stop when disconnected/auth expired rather than repeatedly issuing unusable requests.
          if (controller.signal.aborted || error instanceof TypeError || result.message.includes("登录已过期")) stop.current = true;
        }
        if (!mounted.current) return;
        finished++;
        setResults(previous => [...previous, result]);
      }
      if (queue.length && mounted.current) setMessage(finished < queue.length ? `已停止，剩余 ${queue.length - finished} 人尚未处理；已保存的评审不受影响。` : "本轮批量初评已结束。失败项可核对原因后再次运行，已完成的人会自动跳过。");
    } catch (error) {
      if (mounted.current) setMessage(error instanceof Error ? error.message : "无法读取待评审名单，请稍后重试。");
    } finally {
      activeRequest.current = null;
      locked.current = false;
      if (mounted.current) {
        setCurrent(""); setRunning(false); setStopping(false);
        void refreshRef.current();
      }
    }
  }
  const pending = data.candidates.filter(c => eligible(c, batch)).length;
  const success = results.filter(r => r.ok).length;
  return <section className="panel pad stack" aria-label="批量初评">
    <div className="section-line" style={{ marginTop: 0, flexWrap: "wrap", gap: 16 }}>
      <div><h2>一键批量初评</h2><p className="muted">{batch || "请选择招新批次"} · 待初评 {pending} 人</p></div>
      <div className="inline">
        <button className="btn primary" disabled={running || !pending} onClick={() => void start()}>{running ? "批量初评中…" : `一键初评 ${pending} 人`}</button>
        {running && <button className="btn" disabled={stopping} onClick={() => { stop.current = true; setStopping(true); }}>{stopping ? "正在停止…" : "完成当前评审后停止"}</button>}
      </div>
    </div>
    <p className="field-note">仅处理当前批次尚未初评的正式报名，逐人调用 AI 并保存结果。单人失败会继续处理下一位。运行期间请保持本页面打开；离开或刷新页面后，需要重新点击继续处理未完成人员。</p>
    <div role="status" aria-live="polite">
      {running && <p>{runBatch} · {current ? `正在评审：${current}` : "正在准备"}{stopping ? " · 当前请求结束后停止" : ""}</p>}
      {total > 0 && <><progress aria-label="批量初评进度" value={results.length} max={total} style={{ width: "100%", accentColor: "#222" }} /><p>已处理 {results.length} / {total} · 成功 {success} · 失败 {results.length - success}</p></>}
      {message && <p>{message}</p>}
    </div>
    {results.length > 0 && <details open><summary>本轮处理结果</summary><ul>{results.map(r => <li key={r.id} style={{ overflowWrap: "anywhere", marginBlock: 8 }}><strong>{r.name}</strong> · {r.ok ? "成功" : "失败"}：{r.message}</li>)}</ul></details>}
  </section>;
}
