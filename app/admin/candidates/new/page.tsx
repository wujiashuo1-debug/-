import { requireAdmin } from "@/lib/auth/authorization";
import IntakeForm from "@/components/intake/intake-form";
import { Suspense } from "react";
export default async function Page() {
  await requireAdmin();
  return (
    <Suspense fallback={<p>正在准备页面…</p>}>
      <div className="stack"><h1>新增候选人</h1><p className="muted">上传报名表自动填入信息，核对后即可建档；没有文档也可以手动录入。</p><IntakeForm role="admin" /></div>
    </Suspense>
  );
}
