import { businessRequest } from "@/lib/recruitment/http";
import { currentUser } from "@/lib/auth/session";
import { intakeContext, confirmApplication } from "@/lib/intake/service";
export const runtime = "nodejs";
export async function GET(request: Request) { const user = await currentUser(); return businessRequest(request, user?.role || "student", intakeContext); }
export async function POST(request: Request) { const user = await currentUser(); return businessRequest(request, user?.role || "student", confirmApplication); }
