import Dashboard from "@/components/workbench/dashboard";
import { requireAdmin } from "@/lib/auth/authorization";
export default async function Page() {
  await requireAdmin();
  return <Dashboard />;
}
