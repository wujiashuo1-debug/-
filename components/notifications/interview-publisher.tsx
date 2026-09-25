"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { Candidate } from "@/types/domain";
import type { InterviewNotice } from "@/types/notifications";
import { notificationRequest } from "@/lib/client/notification-request";
import { displayTime } from "@/lib/dates";
import { useStore } from "@/components/workbench/store";

export default function InterviewPublisher({candidate:c}:{candidate:Candidate}) {
  const {refresh}=useStore();const interview=c.interviews.at(-1);
  const [time,setTime]=useState(interview?.scheduledAt||""),[location,setLocation]=useState(interview?.location||"");
  const [owner,setOwner]=useState(interview?.owner||""),[instructions,setInstructions]=useState(interview?.instructions||"请按时到场参加面试，无需在网站提交面试材料。");
  const [notices,setNotices]=useState<InterviewNotice[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [preview,setPreview]=useState<"publish"|"cancel"|null>(null);
  const [message,setMessage]=useState("");
  useEffect(()=>{
    let alive=true;
    const load=()=>notificationRequest<{notifications:InterviewNotice[]}>(`/api/admin/interview-notices?candidateId=${encodeURIComponent(c.id)}`).then(d=>{if(alive)setNotices(d.notifications);}).catch(e=>{if(alive)setError(e.message);});
    void load();const timer=setInterval(()=>{if(document.visibilityState==="visible")void load();},15000);return()=>{alive=false;clearInterval(timer);};
  },[c.id]);
  const current=notices.find(n=>n.interviewId===interview?.id);
  async function publish() {
    if(busy||!preview)return;setBusy(true);setError("");
    try{
      const result=await notificationRequest<{notifications:InterviewNotice[]}>("/api/admin/interview-notices",{action:preview,candidateId:c.id,revision:c.revision,scheduledAt:time,location,owner,instructions});
      setNotices(result.notifications);setPreview(null);setMessage("通知已保存并发布。请以下方最新发布状态为准。");await refresh();
    }catch(e){setError(e instanceof Error?e.message:"发布失败，请重试。");}finally{setBusy(false);}
  }
  return <section className="panel pad stack" aria-label="面试通知发布">
    <h2>面试通知</h2><p>填写安排并预览，确认发布后，{c.name} 登录自己的账号即可看到弹窗和右上角通知。下方的面试记录、评分与个性化问题仅供后台使用。</p>
    {!c.userId&&<p className="notice">此报名尚未关联学生账号。发布后需先在 <Link href="/admin/accounts">学生账号管理</Link> 补齐或关联账号，学生才能看到通知。</p>}
    {current&&<p className="notice" role="status">最新发布：{current.state==="cancelled"?"已取消":"已发布"} · {current.scheduledAt.replace("T"," ")} · {current.location} · {c.userId?(current.readAt?`学生已读（${displayTime(current.readAt)}）`:"学生未读"):"等待关联账号"} · 第 {current.version} 版</p>}
    {!current&&<p className="field-note">尚未发布通知。已有的面试记录不会自动发送给学生。</p>}
    <form className="stack" onChange={()=>setPreview(null)} onSubmit={e=>{e.preventDefault();setPreview("publish");setError("");}}>
      <fieldset disabled={busy||interview?.status==="已完成"} className="stack" style={{border:0,padding:0,minWidth:0}}>
        <div className="form-grid"><label>通知中的面试时间（北京时间）<input type="datetime-local" required value={time} onChange={e=>setTime(e.target.value)} /></label><label>面试地点<input required maxLength={300} placeholder="例如：教学楼 A 座 302 室" value={location} onChange={e=>setLocation(e.target.value)} /></label><label>面试负责人<input required maxLength={100} value={owner} onChange={e=>setOwner(e.target.value)} /></label></div>
        <label>到场说明 / 取消说明<textarea aria-label="到场说明 / 取消说明" maxLength={2000} value={instructions} onChange={e=>setInstructions(e.target.value)} /></label>
        <div className="actions"><button className="btn primary" type="submit">预览{current?"更新后的":""}面试通知</button>{current?.state==="published"&&<button className="btn" type="button" onClick={()=>{setPreview("cancel");setError("");}}>取消本次面试…</button>}</div>
      </fieldset>
    </form>
    {preview&&<section className="notice stack" aria-label="学生通知预览"><h3>{preview==="cancel"?"面试取消通知":"面试邀请 / 安排更新"}</h3><p>收件人：{c.name}{c.email?`（${c.email}）`:""}</p><p>{preview==="cancel"?"原面试时间":"面试时间"}：{(preview==="cancel"?current?.scheduledAt:time)?.replace("T"," ")}（北京时间）</p><p>地点：{preview==="cancel"?current?.location:location}</p>{preview==="cancel"&&<p>本次面试已取消，请勿按原安排到场。请确认下方填写的是取消原因或后续安排。</p>}<p className="notification-copy">{instructions}</p><button className="btn primary" disabled={busy} onClick={()=>void publish()}>{busy?"正在发布…":preview==="cancel"?"确认发布取消通知":"确认发布面试通知"}</button></section>}
    {interview?.status==="已完成"&&<p className="field-note">本次面试已完成，已发布通知及阅读记录保留。</p>}
    {error&&<p className="notice" role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
  </section>;
}
