import { requireAdmin } from "@/lib/auth/authorization";
import { Settings } from "@/components/workbench/management";
import { Suspense } from "react";
export default async function Page() {
  await requireAdmin();
  return (
    <Suspense fallback={<p>正在准备页面…</p>}>
      <Settings />
    </Suspense>
  );
}
