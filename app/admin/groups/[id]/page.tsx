import { requireAdmin } from "@/lib/auth/authorization";
import { Groups } from "@/components/workbench/management";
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
      <Groups id={id} />
    </Suspense>
  );
}
