import { requireAdmin } from "@/lib/auth/authorization";
import { InterviewDetail } from "@/components/workbench/interviews";
import { Suspense } from "react";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  return (
    <Suspense fallback={<p>正在读取档案…</p>}>
      <InterviewDetail id={id} />
    </Suspense>
  );
}
