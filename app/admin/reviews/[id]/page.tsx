import { requireAdmin } from "@/lib/auth/authorization";
import { ReviewDetail } from "@/components/workbench/evaluations";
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
      <ReviewDetail id={id} />
    </Suspense>
  );
}
