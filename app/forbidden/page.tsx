import Link from "next/link";
import { requireUser } from "@/lib/auth/authorization";
export default async function Page() {
  const user = await requireUser();
  return (
    <main className="empty">
      <h1>你没有访问这个区域的权限</h1>
      <p>管理员工作台仅向已授权的管理员开放。</p>
      <Link
        className="btn primary"
        href={user.role === "admin" ? "/admin" : "/student"}
      >
        返回我的首页
      </Link>
    </main>
  );
}
