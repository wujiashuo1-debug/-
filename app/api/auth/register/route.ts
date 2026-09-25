import { authRequest } from "@/lib/auth/http";
import { register } from "@/lib/auth/service";
export const runtime = "nodejs";
export async function POST(request: Request) {
  return authRequest(request, register, "register");
}
