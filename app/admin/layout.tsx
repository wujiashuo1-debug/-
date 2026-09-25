import { requireAdmin } from "@/lib/auth/authorization";
import { StoreProvider } from "@/components/workbench/store";
import Shell from "@/components/workbench/shell";
export const runtime = "nodejs";
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireAdmin();
  return (
    <StoreProvider>
      <Shell userName={user.name}>{children}</Shell>
    </StoreProvider>
  );
}
