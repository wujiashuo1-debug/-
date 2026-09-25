import { authRequest } from "@/lib/auth/http";
import { login } from "@/lib/auth/service";
export const runtime = "nodejs";
export async function POST(request: Request) {
  return authRequest(request, login, "login");
}
