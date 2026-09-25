"use client";
import { useEffect, useRef, useState } from "react";
import type { InterviewNotice } from "@/types/notifications";
import { notificationRequest } from "@/lib/client/notification-request";
import { displayTime } from "@/lib/dates";

export default function StudentNotifications() {
  const [notices,setNotices]=useState<InterviewNotice[]>([]);
  const [open,setOpen]=useState(false),[selected,setSelected]=useState<string|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const dialog=useRef<HTMLDialogElement>(null);
  const opened=useRef(false),fetching=useRef(false);
  const shown=useRef(new Set<string>());
  useEffect(()=>{
    let alive=true;
    async function load() {
      if(fetching.current)return;fetching.current=true;
      try {
        const data=await notificationRequest<{notifications:InterviewNotice[]}>("/api/student/notifications");
        if(!alive)return;
        setNotices(data.notifications);setError("");
        const unread=data.notifications.find(n=>!n.readAt&&!shown.current.has(`${n.id}:${n.version}`));
        if(unread&&!opened.current) {shown.current.add(`${unread.id}:${unread.version}`);setSelected(unread.id);opened.current=true;setOpen(true);}
      }catch(e){if(alive)setError(e instanceof Error?e.message:"通知加载失败");}
      finally{fetching.current=false;}
    }
    void load();const timer=setInterval(()=>{if(document.visibilityState==="visible")void load();},15000);
    const focus=()=>void load();window.addEventListener("focus",focus);
    const visible=()=>{if(document.visibilityState==="visible")void load();};document.addEventListener("visibilitychange",visible);
    return()=>{alive=false;clearInterval(timer);window.removeEventListener("focus",focus);document.removeEventListener("visibilitychange",visible);};
  },[]);
  useEffect(()=>{const d=dialog.current;if(open&&!d?.open)d?.showModal();else if(!open&&d?.open)d.close();},[open]);
  function close(){opened.current=false;setOpen(false);}
  async function read(n:InterviewNotice) {
    if(busy)return;setBusy(true);setError("");
    try{const data=await notificationRequest<{notifications:InterviewNotice[]}>("/api/student/notifications",{id:n.id,version:n.version});setNotices(data.notifications);close();}
    catch(e){setError(e instanceof Error?e.message:"已读状态保存失败，请稍后重试。");}
    finally{setBusy(false);}
  }
  const current=notices.find(n=>n.id===selected);
  const unread=notices.filter(n=>!n.readAt).length;
  return <>
    <button className="btn notification-trigger" aria-label={`通知，${unread} 条未读${error?"，加载异常":""}`} onClick={()=>{setSelected(null);opened.current=true;setOpen(true);}}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5l-2 3Z"/><path d="M10 21h4M12 2v2"/></svg>
      通知 {unread>0&&<span className="notification-count">{unread}</span>}{error&&<span aria-hidden="true">!</span>}
    </button>
    <dialog ref={dialog} className="notification-dialog" aria-labelledby="notification-title" onCancel={close} onClose={close}>
      <div className="section-line"><h2 id="notification-title">{current?.title||"我的通知"}</h2><button className="btn" onClick={close} aria-label="关闭通知">关闭</button></div>
      {error&&<p role="alert" className="notice">{error}</p>}
      {current ? <div className="stack">
        <p className="muted">{current.batch} · {current.readAt?"已读":"未读"}</p>
        {current.state==="cancelled"&&<p className="notice"><strong>本次面试已取消，请勿按原安排到场。</strong></p>}
        <dl className="notification-facts"><div><dt>{current.state==="cancelled"?"原面试时间":"面试时间"}</dt><dd>{current.scheduledAt.replace("T"," ")}<small>北京时间（UTC+8）</small></dd></div><div><dt>{current.state==="cancelled"?"原面试地点":"面试地点"}</dt><dd>{current.location}</dd></div></dl>
        <p className="notification-copy">{current.instructions||(current.state==="published"?"请按时到场参加面试，无需在网站提交面试材料。":"后续安排请留意站内通知。")}</p>
        <p className="field-note">发布于 {displayTime(current.publishedAt)} · 请以这里的最新安排为准。</p>
        <div className="actions"><button className="btn primary" disabled={busy} onClick={()=>void read(current)}>{busy?"正在保存…":current.readAt?"关闭已读通知":"我已阅读"}</button><button className="btn" onClick={()=>setSelected(null)}>全部通知</button></div>
      </div> : <div className="stack">
        <p className="muted">{unread} 条未读。面试安排更新后会再次提醒你。</p>
        {!notices.length&&<p>暂时没有通知，请关注后续面试安排。</p>}
        {notices.map(n=><button key={n.id} className="notification-item" onClick={()=>{shown.current.add(`${n.id}:${n.version}`);setSelected(n.id);}}><span><strong>{n.title}</strong> · {n.readAt?"已读":"未读"}</span><span>{n.batch}</span><span>{n.scheduledAt.replace("T"," ")} · {n.location}</span></button>)}
      </div>}
    </dialog>
  </>;
}
