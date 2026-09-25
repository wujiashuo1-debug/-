import { requireAdmin } from "@/lib/auth/authorization";
import { Candidates } from "@/components/workbench/candidates";
import { Suspense } from "react";
export default async function Page() {
  await requireAdmin();
  return (
    <Suspense fallback={<p>正在准备页面…</p>}>
      <Candidates />
    </Suspense>
  );
}
