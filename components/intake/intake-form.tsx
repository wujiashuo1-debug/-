"use client";
import { uploadFile } from "@/lib/client/upload";
import { intakeRequest } from "@/lib/client/intake-request";
import RecruitmentPath from "@/components/brand/recruitment-path";
import UploadStatus from "./upload-status";
import { clientId } from "@/lib/client-id";
import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { applicationSections, applicationChoices, applicationLabels, multipleChoiceFields, requiredApplicationFields, type ApplicationFields, type ApplicationAttachment } from "@/lib/application-fields";
import type { RecruitmentBatch } from "@/types/domain";
import { today } from "@/lib/dates";
type Context = { user: { role: "admin" | "student"; name: string; email: string }; batches: RecruitmentBatch[]; applications: { id: string; batchId: string; name: string }[]; drafts: { id: string; expiresAt: number }[] };
export default function IntakeForm({ role }: { role: "admin" | "student" }) {
  const router = useRouter();
  const [context, setContext] = useState<Context | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"manual" | "upload">(role === "admin" ? "upload" : "manual");
  const [fields, setFields] = useState<ApplicationFields>({}), [batchId, setBatchId] = useState("");
  const [draftId, setDraftId] = useState(""), [rawText, setRawText] = useState(""), [warnings, setWarnings] = useState<string[]>([]);
  const [files, setFiles] = useState<ApplicationAttachment[]>([]), [originalId, setOriginalId] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);
  const token = useRef(""); const lock = useRef(false);
  const uploadController = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  useEffect(() => () => uploadController.current?.abort(), []);
  useEffect(() => { let active = true; intakeRequest<Context>("/api/intake").then(value => {
    if (!active) return; setContext(value); setBatchId(value.batches.find(batch => batch.startsAt <= today() && batch.endsAt >= today())?.id || value.batches[0]?.id || "");
    setFields(role === "student" ? { name: value.user.name, email: value.user.email } : {}); token.current = clientId();
  }).catch(failure => { if (active) setError(failure.message); }); return () => { active = false; }; }, [role]);
  const existing = role === "student" ? context?.applications.find(item => item.batchId === batchId) : undefined;
  const missingFields = [...requiredApplicationFields].filter(key => !fields[key]?.trim()).map(key => applicationLabels[key]);
  if (!fields.motivation?.trim() && !fields.motivationReasons?.trim()) missingFields.push("加入动机（勾选或补充说明，二选一）");
  function update(key: string, value: string) { setFields(previous => ({ ...previous, [key]: value })); setConfirmed(false); }
  function adopt(value: { draftId: string; fields: ApplicationFields; text: string; warnings: string[]; file: ApplicationAttachment }) {
    setDraftId(value.draftId); setFields({ ...(role === "student" ? { name: context?.user.name || "", email: context?.user.email || "" } : {}), ...Object.fromEntries(Object.entries(value.fields).filter(([, content]) => content.trim())) });
    setRawText(value.text); setWarnings(value.warnings); setFiles([value.file]); setOriginalId(value.file.id); setMode("upload"); setConfirmed(false); token.current = clientId();
  }
  async function upload(file: File | undefined, purpose: "parse" | "attachment") {
    if (!file || lock.current) return; lock.current = true; setBusy(true); setError("");
    uploadController.current = new AbortController(); setProgress(0);
    try { const value = await uploadFile(file, purpose, { signal: uploadController.current.signal, onProgress: setProgress }); if (purpose === "parse") adopt(value); else setFiles(previous => [...previous, value.file]); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "上传失败，请重试。"); }
    finally { uploadController.current = null; setProgress(null); lock.current = false; setBusy(false); }
  }
  async function restore(id: string) { if (lock.current) return; lock.current = true; setBusy(true); setError(""); try { const value = await intakeRequest<Parameters<typeof adopt>[0]>(`/api/intake/drafts/${id}`); adopt(value); } catch (failure) { setError(failure instanceof Error ? failure.message : "无法恢复草稿。"); } finally { lock.current = false; setBusy(false); } }
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (lock.current) return; lock.current = true; setBusy(true); setError("");
    try {
      if (!existing && missingFields.length) throw new Error(`请补充：${missingFields.join("、")}。`);
      const value = await intakeRequest<{ id: string }>("/api/intake", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields, batchId, draftId: draftId || undefined, fileIds: files.filter(file => file.id !== originalId).map(file => file.id), submissionKey: token.current }) });
      router.push(role === "admin" ? `/admin/candidates/${value.id}` : "/student/progress"); router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "保存失败，请重试。"); }
    finally { lock.current = false; setBusy(false); }
  }
  if (!context) return <div className="notice" role={error ? "alert" : "status"}>{error || "正在准备报名表…"}{error && <button className="btn spaced" onClick={() => window.location.reload()}>重新加载</button>}</div>;
  return <div className="stack">
    <RecruitmentPath />
    <div className="actions" role="group" aria-label="报名资料录入方式">
      <button className={`btn ${mode === "upload" ? "primary" : ""}`} disabled={busy} onClick={() => setMode("upload")}>上传报名表</button>
      <button className={`btn ${mode === "manual" ? "primary" : ""}`} disabled={busy} onClick={() => setMode("manual")}>{role === "admin" ? "手动录入" : "在线填写"}</button>
    </div>
    {!context.batches.length && <p className="notice">暂无招新批次。请先由管理员在“设置”中创建批次。</p>}
    <label className="panel pad">招新批次<select value={batchId} disabled={busy} onChange={event => { setBatchId(event.target.value); setConfirmed(false); }}><option value="">请选择批次</option>{context.batches.map(batch => <option key={batch.id} value={batch.id}>{batch.name} · {batch.startsAt} 至 {batch.endsAt}</option>)}</select></label>
    {existing && <p className="notice">你已提交这个批次的报名。再次上传会补充到原申请，原报名内容保持不变，不会重复创建档案。</p>}
    {mode === "upload" && <section className="panel pad stack">
      <h2>{draftId ? "已识别，请核对信息" : "上传你填写好的报名表"}</h2>
      <p className="muted">支持 .docx，最大 10 MB。自动识别表格、填写内容和复选框；确认后才进入候选人库。</p>
      <label className="dropzone" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); if (event.dataTransfer.files.length > 1) setError("每次请选择一份报名表。"); else void upload(event.dataTransfer.files[0], "parse"); }}>
        <span>{busy ? "正在上传 / 解析…" : "点击选择或拖入 .docx 报名表"}</span>
        <input type="file" accept=".docx" aria-label="选择报名表" disabled={busy} onChange={event => { void upload(event.target.files?.[0], "parse"); event.target.value = ""; }} />
      </label>
      {context.drafts.length > 0 && !draftId && <details><summary>恢复未提交草稿（保留 24 小时）</summary>{context.drafts.map((draft, index) => <button type="button" key={draft.id} className="btn spaced" disabled={busy} onClick={() => void restore(draft.id)}>恢复草稿 {index + 1}</button>)}</details>}
      {warnings.map((warning, index) => <p className="notice" key={index}>{warning}</p>)}
      {draftId && !existing && missingFields.length > 0 && <p className="notice">请检查并补充：{missingFields.join("、")}。</p>}
      {rawText && <details><summary>对照文档提取原文</summary><pre className="raw-text">{rawText}</pre></details>}
    </section>}
    {progress !== null && <UploadStatus progress={progress} cancel={() => uploadController.current?.abort()} />}
    {error && <p ref={errorRef} tabIndex={-1} className="notice" role="alert">{error}</p>}
    {(mode === "manual" || draftId || existing) && <form className="stack" onSubmit={submit}>
      {!existing && applicationSections.map((section, sectionIndex) => <fieldset className="panel pad stack intake-fieldset" disabled={busy} key={section.title}><legend>{section.title}</legend><div className="form-grid">
        {section.fields.map(([key, label]) => {
          const value = fields[key] || ""; const choices = applicationChoices[key];
          if (choices && multipleChoiceFields.has(key)) return <div key={key} className="full"><span>{label}{key === "motivationReasons" ? "（与下方补充说明至少填写一项）" : ""}{requiredApplicationFields.has(key) ? " *" : ""}</span><div className="intake-choices">{choices.map(choice => <label key={choice}><input type="checkbox" checked={value.split("、").includes(choice)} onChange={event => update(key, event.target.checked ? [...value.split("、").filter(Boolean), choice].join("、") : value.split("、").filter(item => item !== choice).join("、"))} />{choice}</label>)}</div>{value && <p className="field-note">已选：{value}</p>}</div>;
          return <label key={key} className={sectionIndex === 0 ? "" : "full"}>{label}{requiredApplicationFields.has(key) ? " *" : ""}
            {choices ? <select value={value} required={requiredApplicationFields.has(key)} onChange={event => update(key, event.target.value)}><option value="">请选择</option>{[...new Set([...choices, ...(value ? [value] : [])])].map(choice => <option key={choice}>{choice}</option>)}</select> : sectionIndex === 0 ? <input value={value} type={key === "email" ? "email" : "text"} maxLength={key === "email" ? 254 : 100} required={requiredApplicationFields.has(key)} onChange={event => update(key, event.target.value)} /> : <textarea value={value} rows={3} maxLength={6000} placeholder={key === "motivation" ? "请勾选上方动机，或在此补充说明（二选一必填）" : key.endsWith("Experience") ? "没有相关经验可填“无”" : "选填，按实际情况补充"} onChange={event => update(key, event.target.value)} />}
          </label>;
        })}
      </div></fieldset>)}
      <section className="panel pad stack"><h3>{existing ? "补充附件" : "补充报名表 / 作品附件（选填）"}</h3><p className="field-note">DOCX、PDF、PNG、JPG；简历和作品也可在此上传。单个最大 10 MB，每份报名最多 10 个附件。在线填写无需上传文件。</p>
        <input type="file" aria-label="补充附件" accept=".docx,.pdf,.png,.jpg,.jpeg" disabled={busy || files.length >= 10} onChange={event => { void upload(event.target.files?.[0], "attachment"); event.target.value = ""; }} />
        {files.map(file => <div className="inline" key={file.id}><a href={`/api/files/${file.id}`}>{file.name} ↗</a><small>{Math.ceil(file.size / 1024)} KB</small>{file.id !== originalId && <button className="btn" type="button" disabled={busy} onClick={() => setFiles(previous => previous.filter(item => item.id !== file.id))}>移除</button>}</div>)}
      </section>
      <label className="intake-confirm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)} required />{existing ? "我确认将附件补充到现有报名，不覆盖原资料。" : "我已核对以上内容，确认将其作为正式报名资料提交。"}</label>
      <button className="btn primary" disabled={busy || !confirmed || !batchId || (Boolean(existing) && !files.length)}>{busy ? "正在处理，请稍候…" : existing ? "确认补充附件" : "确认提交"}</button>
    </form>}
  </div>;
}
