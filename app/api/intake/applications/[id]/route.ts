import { businessRequest } from "@/lib/recruitment/http";
import { currentUser } from "@/lib/auth/session";
import { applicationDetails } from "@/lib/intake/service";
export const runtime = "nodejs";
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) { const { id } = await params; const user = await currentUser(); return businessRequest(request, user?.role || "student", session => applicationDetails(session, id)); }
