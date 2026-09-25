import { businessRequest, BusinessError } from "@/lib/recruitment/http";
import { accountAudit, provisionAccounts, correctAccountEmail } from "@/lib/accounts/provision";
export const runtime = "nodejs";
export async function GET(request: Request) { return businessRequest(request, "admin", () => accountAudit()); }
export async function POST(request: Request) {
  return businessRequest(request, "admin", (user, body) => {
    if (body.action === "provision") return provisionAccounts(user, body);
    if (body.action === "email") return correctAccountEmail(user, body);
    throw new BusinessError("不支持的账号操作。");
  });
}
