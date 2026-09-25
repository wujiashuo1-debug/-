"use client";
import { clientId } from "@/lib/client-id";
import { useEffect, useRef, useState } from "react";
import { applicationSections, sourceLabels, type ApplicationFields, type ApplicationAttachment } from "@/lib/application-fields";
import { uploadFile } from "@/lib/client/upload";
import { intakeRequest } from "@/lib/client/intake-request";
import UploadStatus from "./upload-status";
type Details = { fields: ApplicationFields; source: string; attachments: ApplicationAttachment[]; text: string; batchId: string; confirmedAt: string };
export default function ApplicationDetails({ id, attachmentsOnly = false }: { id: string; attachmentsOnly?: boolean }) {
  const [details, setDetails] = useState<Details | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const uploadController = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  useEffect(() => () => uploadController.current?.abort(), []);
  const [pending, setPending] = useState<ApplicationAttachment | null>(null); const submissionKey = useRef("");
  async function load() { setDetails(await intakeRequest<Details>(`/api/intake/applications/${id}`)); }
  useEffect(() => { let active = true; intakeRequest<Details>(`/api/intake/applications/${id}`).then(value => { if (active) setDetails(value); }).catch(failure => { if (active) setError(failure.message); }); return () => { active = false; }; }, [id]);
  async function choose(file: File | undefined) { if (!file || busy) return; setBusy(true); setError(""); setMessage(""); uploadController.current = new AbortController(); setProgress(0); try { const value = await uploadFile(file, "attachment", { signal: uploadController.current.signal, onProgress: setProgress }); setPending(value.file); submissionKey.current = clientId(); } catch (failure) { setError(failure instanceof Error ? failure.message : "上传失败。"); } finally { uploadController.current = null; setProgress(null); setBusy(false); } }
  async function confirm() {
    if (!pending || !details || busy) return; setBusy(true); setError("");
    try { await intakeRequest("/api/intake", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ batchId: details.batchId, targetId: id, fileIds: [pending.id], submissionKey: submissionKey.current }) }); setPending(null); await load(); setMessage("附件已关联到这份报名，未创建新的候选人。"); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "保存失败。"); } finally { setBusy(false); }
  }
  return <div className="stack spaced">
    {progress !== null && <UploadStatus progress={progress} cancel={() => uploadController.current?.abort()} />}
    {error && <p className="notice" role="alert">{error}</p>}
    {details && <><p className="field-note">资料来源：{sourceLabels[details.source] || "历史报名"} · 确认于 {new Date(details.confirmedAt).toLocaleString("zh-CN")}</p>
      {!attachmentsOnly && <details><summary>查看完整的已确认报名信息</summary>{applicationSections.map(section => <section className="spaced" key={section.title}><h3>{section.title}</h3><dl className="facts spaced">{section.fields.map(([key, label]) => <div key={key}><dt>{label}</dt><dd className="raw-text">{details.fields[key] || "未填写"}</dd></div>)}</dl></section>)}</details>}
      <div><h3>原始报名表与附件</h3>{!details.attachments.length && <p className="muted">尚未上传附件，在线报名资料已正常保存。</p>}{details.attachments.map(file => <p key={file.id}><a className="btn spaced" href={`/api/files/${file.id}`}>下载{file.name.toLowerCase().endsWith(".docx") ? "原始报名表" : "附件"}：{file.name} ↗</a></p>)}</div>
      {details.text && <details><summary>查看原文 / 文档提取文本</summary><pre className="raw-text">{details.text}</pre></details>}
      <label>补充附件<input type="file" accept=".docx,.pdf,.png,.jpg,.jpeg" aria-label="补充这份报名的附件" disabled={busy || details.attachments.length >= 10} onChange={event => { void choose(event.target.files?.[0]); event.target.value = ""; }} /></label>
      <p className="field-note">支持 DOCX、PDF、PNG、JPG，单个最大 10 MB，最多 10 个。选择文件后会自动上传，再点击“确认关联到当前报名”完成保存。</p>
      {pending && <div className="notice"><p>待确认：{pending.name}</p><button className="btn primary spaced" disabled={busy} onClick={() => void confirm()}>{busy ? "正在保存附件…" : "确认关联到当前报名"}</button></div>}
      {message && <p className="success" role="status">{message}</p>}
    </>}
  </div>;
}
