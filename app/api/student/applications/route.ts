import { businessRequest } from "@/lib/recruitment/http";
import { apply } from "@/lib/recruitment/student";
export const runtime = "nodejs";
export async function POST(request: Request) {
  return businessRequest(request, "student", apply);
}
