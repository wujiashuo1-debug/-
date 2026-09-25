import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:net";
const directory = mkdtempSync(join(tmpdir(), "jia-auth-test-"));
const dbPath = join(directory, "test.sqlite");
const invite = randomBytes(32).toString("hex");
const password = "Test-only!" + randomBytes(16).toString("hex");
const listener = createServer();
await new Promise((r) => listener.listen(0, "127.0.0.1", r));
const port = listener.address().port;
await new Promise((r) => listener.close(r));
const origin = `http://localhost:${port}`;
const child = spawn(
  process.execPath,
  [resolve("node_modules/next/dist/bin/next"), "start", "--port", String(port)],
  {
    env: {
      ...process.env,
      AUTH_DB_PATH: dbPath,
      ADMIN_INVITE_CODE: invite,
      APP_ORIGIN: origin,
      AUTH_ALLOW_HTTP: process.env.AUTH_TEST_HTTP === "true" ? "true" : "false",
    },
    stdio: "ignore",
  },
);
let passed = 0;
function ok(value, label) {
  assert.ok(value, label);
  passed++;
  console.log("PASS", label);
}
async function post(route, body, cookie = "", requestOrigin = origin) {
  return fetch(origin + "/api/auth/" + route, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: requestOrigin,
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
    redirect: "manual",
  });
}
async function page(path, cookie = "") {
  return fetch(origin + path, {
    headers: cookie ? { Cookie: cookie } : {},
    redirect: "manual",
  });
}
function cookie(r) {
  return r.headers.get("set-cookie")?.split(";")[0] || "";
}
const student = {
  name: "测试学生",
  email: "student@example.test",
  password,
  confirmPassword: password,
  role: "student",
};
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error("Test server stopped");
    try {
      const r = await page("/login");
      if (r.status === 200) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  assert.ok(ready, "server ready");
  ok(
    (await page("/admin")).headers.get("location") === "/login",
    "未登录管理员页面跳转登录",
  );
  ok(
    (await page("/student")).headers.get("location") === "/login",
    "未登录学生页面跳转登录",
  );
  let r = await post("register", { ...student, role: "admin" });
  ok(r.status === 400, "伪造管理员角色但无邀请码被拒绝");
  r = await post("register", {
    ...student,
    role: "admin",
    inviteCode: "wrong",
  });
  ok(
    r.status === 400 &&
      (await r.json()).error === "管理员邀请码无效，请确认后重试。",
    "错误邀请码友好提示",
  );
  r = await post("register", { ...student, email: "bad" });
  ok(r.status === 400, "邮箱格式校验");
  r = await post("register", { ...student, password: "short" });
  ok(r.status === 400, "短密码校验");
  r = await post("register", { ...student, confirmPassword: "different" });
  ok(r.status === 400, "确认密码校验");
  r = await post("register", student, "", "https://untrusted.example");
  ok(r.status === 403, "跨来源注册拒绝");
  r = await post("register", { ...student, isAdmin: true, inviteCode: invite });
  const studentCookie = cookie(r);
  ok(
    r.status === 200 && (await r.json()).redirect === "/student",
    "学生注册及额外权限字段不影响角色",
  );
  ok(
    /HttpOnly/i.test(r.headers.get("set-cookie")) &&
      /Secure/i.test(r.headers.get("set-cookie")) === (process.env.AUTH_TEST_HTTP !== "true") &&
      /SameSite=lax/i.test(r.headers.get("set-cookie")),
    "生产会话 Cookie 安全属性",
  );
  ok(
    (await page("/admin", studentCookie)).headers.get("location") ===
      "/forbidden",
    "学生访问后台被拒绝",
  );
  for (const path of [
    "/admin/candidates/c1",
    "/admin/reviews",
    "/tasks",
    "/candidates/c1",
  ])
    ok(
      (await page(path, studentCookie)).headers.get("location") ===
        "/forbidden",
      `学生无法绕过 ${path}`,
    );
  ok(
    (await page("/student", studentCookie)).status === 200,
    "学生可访问本人首页",
  );
  r = await post("register", { ...student, email: "STUDENT@example.test" });
  ok(r.status === 409, "邮箱大小写去重");
  r = await post("register", {
    ...student,
    name: "测试管理员",
    email: "admin@example.test",
    role: "admin",
    inviteCode: invite,
  });
  const adminCookie = cookie(r);
  ok(
    r.status === 200 && (await r.json()).redirect === "/admin",
    "有效邀请码管理员注册成功",
  );
  ok((await page("/admin", adminCookie)).status === 200, "管理员访问后台成功");
  ok(
    (
      await page("/admin", studentCookie.replace(/=.*/, "=" + "a".repeat(64)))
    ).headers.get("location") === "/login",
    "伪造会话被拒绝",
  );
  r = await post("logout", {}, adminCookie);
  ok(r.status === 200, "退出登录成功");
  ok(
    (await page("/admin", adminCookie)).headers.get("location") === "/login",
    "退出后旧令牌失效",
  );
  r = await post("login", {
    email: "admin@example.test",
    password,
    role: "student",
  });
  ok(
    r.status === 200 && (await r.json()).redirect === "/admin",
    "登录分流使用服务器角色",
  );
  r = await post("login", {
    email: "student@example.test",
    password: "wrong-password",
  });
  ok(r.status === 401, "错误密码被拒绝");
  const db = new DatabaseSync(dbPath);
  const users = db
    .prepare("SELECT role FROM users WHERE email=?")
    .get(student.email);
  ok(users.role === "student", "数据库学生角色未提升");
  const cred = db.prepare("SELECT passwordHash FROM credentials LIMIT 1").get();
  ok(
    cred.passwordHash.startsWith("scrypt:") &&
      !cred.passwordHash.includes(password),
    "密码仅存储加盐哈希",
  );
  db.prepare("UPDATE sessions SET expiresAt=0").run();
  db.close();
  ok(
    (await page("/student", studentCookie)).headers.get("location") ===
      "/login",
    "过期会话拒绝访问",
  );
  for (let i = 0; i < 10; i++)
    await post("login", {
      email: "rate@example.test",
      password: "wrong-password",
    });
  ok(
    (
      await post("login", {
        email: "rate@example.test",
        password: "wrong-password",
      })
    ).status === 429,
    "失败频率限制",
  );
  console.log(`认证集成测试通过：${passed} 项。`);
} finally {
  child.kill("SIGTERM");
  await new Promise((r) =>
    child.exitCode !== null ? r() : child.once("exit", r),
  );
  rmSync(directory, { recursive: true, force: true });
}
