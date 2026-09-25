import "server-only";
import { randomUUID } from "node:crypto";
import { authRepository } from "./repository";
import { database } from "./sqlite";
import { hashPassword, verifyPassword } from "./password";
import { adminInviteService } from "./invite";
import { newSession, revokeSession, setSessionCookie } from "./session";
import { AuthError, fields } from "./validation";
import type { User } from "@/types/auth";
export async function register(input: unknown) {
  const f = fields(input, true);
  let role: User["role"] = "student";
  if (f.requestedRole === "admin") {
    if (!f.inviteCode) throw new AuthError("请输入管理员邀请码。");
    if (!adminInviteService.verify(f.inviteCode))
      throw new AuthError("管理员邀请码无效，请确认后重试。");
    role = "admin";
  }
  if (authRepository.findByEmail(f.email))
    throw new AuthError("该邮箱已注册，请直接登录。", 409);
  const passwordHash = await hashPassword(f.password);
  const now = new Date().toISOString();
  const user: User = {
    id: randomUUID(),
    name: f.name,
    email: f.email,
    role,
    createdAt: now,
    updatedAt: now,
  };
  const session = newSession();
  try {
    authRepository.create(user, passwordHash, session);
  } catch (e) {
    if (authRepository.findByEmail(f.email))
      throw new AuthError("该邮箱已注册，请直接登录。", 409);
    throw e;
  }
  await revokeSession();
  await setSessionCookie(session.token);
  return { redirect: role === "admin" ? "/admin" : "/student" };
}
export async function login(input: unknown) {
  const f = fields(input, false);
  const user = authRepository.findByEmail(f.email);
  const credential = user
    ? database()
        .prepare("SELECT passwordHash FROM credentials WHERE userId=?")
        .get(user.id)
    : undefined;
  // 未注册邮箱也执行等成本哈希，减少明显的账号枚举时间差。
  const encoded = credential?.passwordHash as string | undefined;
  const valid = encoded
    ? await verifyPassword(f.password, encoded)
    : (await hashPassword(f.password), false);
  if (!user || !valid) throw new AuthError("邮箱或密码不正确，请重试。", 401);
  const session = newSession();
  await revokeSession();
  database().prepare("DELETE FROM sessions WHERE expiresAt<=?").run(Date.now());
  database()
    .prepare("INSERT INTO sessions VALUES(?,?,?)")
    .run(session.hash, user.id, session.expires);
  await setSessionCookie(session.token);
  return { redirect: user.role === "admin" ? "/admin" : "/student" };
}
