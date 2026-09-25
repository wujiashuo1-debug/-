"use client";
import Link from "next/link";
import Logout from "@/components/auth/logout";
import { usePathname } from "next/navigation";
import { useStore } from "./store";
const nav = [
  ["/admin", "总览", "▦"], ["/admin/candidates", "候选人库", "◫"],
  ["/admin/reviews", "AI 评审", "✧"], ["/admin/interviews", "面试中心", "◷"],
  ["/admin/interview-activities", "面试活动", "❖"], ["/admin/tasks", "任务评估", "☑"], ["/admin/groups", "项目分组", "◈"],
  ["/admin/analytics", "数据分析", "▥"], ["/admin/accounts", "学生账号", "◎"], ["/admin/settings", "设置", "⚙"],
];
export default function Shell({ children, userName }: { children: React.ReactNode; userName: string }) {
  const pathname = usePathname();
  const { data, batch, setBatch, error, busy, refresh } = useStore();
  const active = (href: string) => href === "/admin" ? pathname === href : pathname.startsWith(href);
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">跳到主要内容</a>
      <header className="workbench-header">
        <div className="workbench-brand-row">
          <Link href="/admin" className="brand"><span>家<span className="brand-plus">+</span></span><div><b>津彩 · 家+团队</b><small>一起，把想法变成可能。</small></div></Link>
          <span className="workspace-label">RECRUITMENT STUDIO <span> / 招新工作台</span></span>
          <div className="inline account-controls"><span className="avatar neutral">{userName.slice(-2)}</span><span className="account-name">{userName}<small>管理员</small></span><Logout /></div>
        </div>
        <nav className="workbench-nav" aria-label="管理端导航">
          {nav.map(([href, label, icon]) => <Link key={href} href={href} className={active(href) ? "active" : ""} aria-current={active(href) ? "page" : undefined}>
            <span aria-hidden="true">{icon}</span>{label}
            {href === "/admin/reviews" && <em>{data.candidates.filter(c => c.recruitmentBatch === batch && ["待 AI 评审", "待二次评估"].includes(c.status)).length}</em>}
          </Link>)}
        </nav>
      </header>
      <div className="workspace">
        <div className="topbar">
          <span className="breadcrumb">工作空间 <span aria-hidden="true">/</span> {nav.find(([href]) => active(href))?.[1] || "候选人工作流"}</span>
          <div className="inline workspace-controls">
            <span className="sync-tag" role="status">{busy ? "正在保存…" : "服务器同步"}</span>
            <label className="sr-only" htmlFor="batch">当前招新批次</label>
            <select id="batch" value={batch} onChange={e => setBatch(e.target.value)}>{!data.batches.length && <option value="">暂无招新批次</option>}{data.batches.map(b => <option key={b.id}>{b.name}</option>)}</select>
            <button className="btn" disabled={busy} onClick={() => void refresh()}>刷新记录</button>
          </div>
        </div>
        {error && <p className="storage-warning" role="alert">{error}</p>}
        <main className="content" id="main-content">{children}</main>
        <footer className="app-footer"><span>津彩 · 家+团队 · 认真看见每一种潜力</span><span>CREATE. EXPLORE. GROW.</span></footer>
      </div>
    </div>
  );
}
