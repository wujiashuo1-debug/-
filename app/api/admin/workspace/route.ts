import { privateJson } from "@/lib/performance/private-json";
import { adminVersion } from "@/lib/performance/versions";
import { businessRequest } from "@/lib/recruitment/http";
import { adminData } from "@/lib/recruitment/repository";
import { adminMutation } from "@/lib/recruitment/admin";
export const runtime = "nodejs";
export async function GET(request: Request) {
  const compact = new URL(request.url).searchParams.get("compact") === "1";
  return businessRequest(request, "admin", user => privateJson(request, user.id, `admin:${compact}:${adminVersion()}`, () => ({ data: adminData(compact) })));
}
export async function POST(request: Request) {
  return businessRequest(request, "admin", (user, body) => adminMutation(user, body, new URL(request.url).searchParams.get("compact") === "1"));
}
