import "server-only";
export class AuthError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function fields(input: unknown, register: boolean) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new AuthError("提交格式不正确，请重试。");
  const d = input as Record<string, unknown>;
  const text = (key: string) =>
    typeof d[key] === "string" ? (d[key] as string) : "";
  const email = text("email").trim().toLowerCase(),
    password = text("password");
  if (!email) throw new AuthError("请输入邮箱。");
  if (email.length > 254 || !/^\S+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new AuthError("请输入有效的邮箱地址。");
  if (password.length < 10 || password.length > 128)
    throw new AuthError("密码长度需要为 10–128 个字符。");
  if (register) {
    if (!text("name").trim() || text("name").trim().length > 60)
      throw new AuthError("请输入 1–60 个字符的姓名。");
    if (password !== text("confirmPassword"))
      throw new AuthError("两次输入的密码不一致。");
    if (d.role !== "student" && d.role !== "admin")
      throw new AuthError("请选择学生或管理员身份。");
    if (text("inviteCode").length > 256)
      throw new AuthError("管理员邀请码无效，请确认后重试。");
  }
  return {
    name: text("name").trim(),
    email,
    password,
    requestedRole: d.role,
    inviteCode: text("inviteCode"),
  };
}
