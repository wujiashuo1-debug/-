import { requireAdmin } from "@/lib/auth/authorization";
import Accounts from "@/components/workbench/accounts";
export default async function Page() { await requireAdmin(); return <Accounts />; }
