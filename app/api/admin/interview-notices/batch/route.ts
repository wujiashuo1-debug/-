import { businessRequest } from "@/lib/recruitment/http";
import { publishInterviewBatch, withdrawNotices } from "@/lib/notifications/service";
export const runtime = "nodejs";
export async function POST(request: Request) {
  return businessRequest(request, "admin", (user, body) =>
    String(body.action) === "withdraw" ? withdrawNotices(user, body) : publishInterviewBatch(user, body),
  );
}
