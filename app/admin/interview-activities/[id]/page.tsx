import { requireAdmin } from "@/lib/auth/authorization";
import { InterviewActivityDetail } from "@/components/workbench/interview-activities";
import { Suspense } from "react";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  return (
    <Suspense fallback={<p>正在读取面试活动…</p>}>
      <InterviewActivityDetail id={id} />
    </Suspense>
  );
}
