import Link from "next/link";
import { requireStudent } from "@/lib/auth/authorization";
import StudentNotifications from "@/components/notifications/student-notifications";
import Logout from "@/components/auth/logout";
import StudentNavigation from "@/components/student/navigation";
export const runtime = "nodejs";
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireStudent();
  return (
    <div className="student-shell">
      <header className="student-header">
        <Link href="/student" className="brand">
          <span>家+</span>
          <div>
            <b>津彩 · 家+团队</b>
            <small>一起，把想法变成可能。</small>
          </div>
        </Link>
        <div className="inline">
          <span className="muted">{user.name} · 学生</span>
          <StudentNotifications />
          <Logout />
        </div>
      </header>
      <StudentNavigation />
      <main className="student-content">{children}</main>
      <footer className="app-footer">
        津彩 · 家+团队 · 认真看见每一种潜力
        <span>你的报名与任务保存在社团服务器中</span>
      </footer>
    </div>
  );
}
