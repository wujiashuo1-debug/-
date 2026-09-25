import { requireAdmin } from "@/lib/auth/authorization";
import { Reviews } from "@/components/workbench/evaluations";
import { Suspense } from "react";
export default async function Page() {
  await requireAdmin();
  return (
    <Suspense fallback={<p>正在准备页面…</p>}>
      <Reviews />
    </Suspense>
  );
}
