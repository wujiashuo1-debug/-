"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
const links = [["/student", "我的首页"], ["/student/apply", "在线报名"], ["/student/progress", "申请进度"], ["/student/tasks", "我的任务"]];
export default function StudentNavigation() {
  const pathname = usePathname();
  return <nav className="student-nav" aria-label="学生端导航">{links.map(([href, label]) => <Link key={href} href={href} aria-current={(href === "/student" ? pathname === href : pathname.startsWith(href)) ? "page" : undefined}>{label}</Link>)}</nav>;
}
