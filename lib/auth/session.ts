import "server-only";
import { randomBytes, createHash } from "node:crypto";
import { cookies } from "next/headers";
import { database } from "./sqlite";
import type { User } from "@/types/auth";
import { secureSessionCookie } from "./cookie-policy";
export const cookieName = "jia_session";
const lifetime = 60 * 60 * 24 * 7;
export const tokenHash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export function newSession() {
  const token = randomBytes(32).toString("hex");
  return {
    token,
    hash: tokenHash(token),
    expires: Date.now() + lifetime * 1000,
  };
}
export async function setSessionCookie(token: string) {
  (await cookies()).set(cookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: secureSessionCookie(),
    path: "/",
    maxAge: lifetime,
  });
}
export async function currentUser(): Promise<User | null> {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  return (
    (database()
      .prepare(
        "SELECT u.* FROM users u JOIN sessions s ON s.userId=u.id WHERE s.tokenHash=? AND s.expiresAt>?",
      )
      .get(tokenHash(token), Date.now()) as unknown as User) || null
  );
}
export async function revokeSession() {
  const jar = await cookies();
  const token = jar.get(cookieName)?.value;
  if (token)
    database()
      .prepare("DELETE FROM sessions WHERE tokenHash=?")
      .run(tokenHash(token));
  jar.set(cookieName, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: secureSessionCookie(),
    path: "/",
    maxAge: 0,
  });
}
