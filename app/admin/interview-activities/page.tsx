import { requireAdmin } from "@/lib/auth/authorization";
import { InterviewActivities } from "@/components/workbench/interview-activities";
import { Suspense } from "react";
export default async function Page() {
  await requireAdmin();
  return (
    <Suspense fallback={<p>正在准备页面…</p>}>
      <InterviewActivities />
    </Suspense>
  );
}
