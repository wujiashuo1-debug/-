"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { intakeRequest } from "@/lib/client/intake-request";
import type { AccountAudit, AccountRow, AccountProvisionResult } from "@/types/accounts";
import { Heading, Badge } from "./ui";
const labels = { create: "待开户", link: "待关联", linked: "已关联", blocked: "需核对" };
const ready = (row: AccountRow) => row.action === "create" || row.action === "link";
export default function Accounts() {
  const [audit, setAudit] = useState<AccountAudit | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [message, setMessage] = useState("");
  const [confirmed, setConfirmed] = useState(false), [filter, setFilter] = useState("all");
  const lock = useRef(false);
  useEffect(() => { let active = true; intakeRequest<AccountAudit>("/api/admin/accounts").then(value => { if (active) setAudit(value); }).catch(e => { if (active) setError(e.message); }); return () => { active = false; }; }, []);
  async function refresh() {
    if (lock.current) return; lock.current = true; setBusy(true); setError(""); setConfirmed(false);
    try { setAudit(await intakeRequest<AccountAudit>("/api/admin/accounts")); }
    catch (e) { setError(e instanceof Error ? e.message : "检查失败，请重试。"); }
    finally { lock.current = false; setBusy(false); }
  }
  async function provision() {
    if (!audit || !confirmed || lock.current) return;
    lock.current = true; setBusy(true); setError(""); setConfirmed(false);
    const approved = new Map(audit.rows.filter(ready).map(row => [row.id, { email: row.email, name: row.name }]));
    let current = audit, created = 0, linked = 0;
    try {
      while (true) {
        const batch = current.rows.filter(row => ready(row) && approved.has(row.id)).slice(0, 20);
        if (!batch.length) break;
        if (batch.some(row => approved.get(row.id)?.email !== row.email || approved.get(row.id)?.name !== row.name)) throw new Error("部分报名身份信息已变化，已停止后续处理，请重新核对。");
        setMessage(`正在补齐账号：已关联 ${linked} / ${approved.size} 份报名…`);
        const result = await intakeRequest<AccountProvisionResult>("/api/admin/accounts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "provision", items: batch.map(row => ({ id: row.id, version: row.version })) }) });
        created += result.created; linked += result.linked; current = result.audit; setAudit(current);
      }
      setMessage(`处理完成：新开通 ${created} 个学生账号，关联 ${linked} 份报名。已有账号密码未修改。${current.counts.blocked ? `另有 ${current.counts.blocked} 份报名需要人工核对。` : ""}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "处理失败，请重新检查。");
      setMessage(`本次已确认完成：新开户 ${created} 个，关联 ${linked} 份报名。请求结果不明确时，请重新检查服务器状态；再次执行不会重复开户。`);
    } finally { lock.current = false; setBusy(false); }
  }
  async function correct(row: AccountRow, email: string) {
    if (lock.current) return; lock.current = true; setBusy(true); setError(""); setConfirmed(false);
    try { setAudit(await intakeRequest<AccountAudit>("/api/admin/accounts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "email", id: row.id, version: row.version, email }) })); setMessage(`${row.name}的开户邮箱已保存，请核对更新后的检查结果。`); }
    catch (e) { setError(e instanceof Error ? e.message : "邮箱保存失败。"); }
    finally { lock.current = false; setBusy(false); }
  }
  const pending = audit?.rows.filter(ready).length || 0;
  const visible = audit?.rows.filter(row => filter === "all" || row.action === filter) || [];
  return <>
    <Heading eyebrow="ONE PERSON, ONE ACCOUNT" title="学生账号补齐" description="直接检查服务器上的全部正式报名，包括管理员手动录入和文档导入；无需导出学生数据。">
      <button className="btn" disabled={busy} onClick={() => void refresh()}>重新检查</button>
    </Heading>
    <section className="panel pad stack">
      <h2>让已有报名，回到学生自己的账号里</h2>
      <p>新账号使用本人邮箱登录，初始密码为 <strong>1234567890</strong>。已有学生账号只关联报名，保留原密码；管理员账号不会被修改。</p>
      <p className="field-note">覆盖所有招新批次。未确认的上传草稿不会开户。系统保留原报名、附件、评审、面试和任务；不会自动发送通知。</p>
      {audit && <div className="account-summary">{Object.entries(audit.counts).map(([key, count]) => <button type="button" key={key} className={`btn ${filter === key ? "primary" : ""}`} disabled={busy} onClick={() => setFilter(filter === key ? "all" : key)}>{labels[key as keyof typeof labels]} · {count} 份</button>)}</div>}
      {!audit && !error && <p role="status">正在检查服务器账号与报名…</p>}
      {audit && <><label className="intake-confirm"><input type="checkbox" checked={confirmed} disabled={busy || !pending} onChange={event => setConfirmed(event.target.checked)} />我已核对名单，同意为待处理报名开户或关联已有学生账号。</label>
        <button className="btn primary" disabled={busy || !confirmed || !pending} onClick={() => void provision()}>{busy ? "正在处理…" : `补齐全部 ${pending} 份待处理报名`}</button>
        <p className="field-note">按钮处理全部待开户／待关联报名，不受下方显示筛选影响。重复检查和执行不会重置密码或新建重复账号。</p></>}
    </section>
    {message && <p className="success spaced" role="status">{message}</p>}
    {error && <p className="notice spaced" role="alert">{error}</p>}
    {audit && <section className="panel spaced">
      <div className="panel-heading"><h2>服务器检查结果</h2><button className="btn" disabled={busy} onClick={() => setFilter("all")}>显示全部 · {audit.rows.length}</button></div>
      <div className="table-scroll"><table className="account-table"><thead><tr><th>姓名 / 批次</th><th>本人邮箱</th><th>处理方式</th><th>说明</th></tr></thead><tbody>{visible.map(row => <tr key={row.id}>
        <td><Link className="text-link" href={`/admin/candidates/${row.id}`}>{row.name}</Link><small className="block">{row.batch}</small></td>
        <td>{row.canEditEmail ? <EmailEditor key={`${row.id}:${row.version}`} row={row} disabled={busy} save={correct} /> : <><span>{row.loginEmail || row.email || "未填写"}</span><small className="block">登录邮箱</small></>}</td>
        <td><Badge tone={row.action === "blocked" ? "yellow" : row.action === "linked" ? "green" : "blue"}>{labels[row.action]}</Badge></td>
        <td><p>{row.reason}</p>{row.action === "link" && <small>将关联：{row.accountName} · {row.loginEmail}</small>}</td>
      </tr>)}</tbody></table></div>
      {!visible.length && <p className="empty">{audit.rows.length ? "当前筛选下没有报名。" : "服务器还没有正式报名记录。"}</p>}
    </section>}
  </>;
}
function EmailEditor({ row, disabled, save }: { row: AccountRow; disabled: boolean; save: (row: AccountRow, email: string) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  if (!editing) return <div className="inline"><span>{row.email || "未填写"}</span><button type="button" className="btn" disabled={disabled} onClick={() => setEditing(true)} aria-label={`更正${row.name}的邮箱`}>更正</button></div>;
  return <form className="inline" onSubmit={event => { event.preventDefault(); const email = String(new FormData(event.currentTarget).get("email") || ""); void save(row, email); }}>
    <input name="email" type="email" required maxLength={254} defaultValue={row.email} disabled={disabled} aria-label={`${row.name}的开户邮箱`} />
    <button className="btn" disabled={disabled}>保存邮箱</button><button type="button" className="btn" disabled={disabled} onClick={() => setEditing(false)}>取消</button>
  </form>;
}
