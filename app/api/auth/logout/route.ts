import { authRequest } from "@/lib/auth/http";
import { revokeSession } from "@/lib/auth/session";
export const runtime = "nodejs";
export async function POST(request: Request) {
  return authRequest(
    request,
    async () => {
      await revokeSession();
      return { redirect: "/login" };
    },
    "logout",
  );
}
