import { privateJson } from "@/lib/performance/private-json";
import { studentVersion } from "@/lib/performance/versions";
import { businessRequest } from "@/lib/recruitment/http";
import { studentWorkspace } from "@/lib/recruitment/student";
export const runtime = "nodejs";
export async function GET(request: Request) {
  return businessRequest(request, "student", user => privateJson(request, user.id, `student:${studentVersion(user.id)}`, () => studentWorkspace(user)));
}
