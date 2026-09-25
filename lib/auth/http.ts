import "server-only";
import { createHash } from "node:crypto";
import { database } from "./sqlite";
import { AuthError } from "./validation";
function limit(key: string, max: number) {
  const db = database(),
    now = Date.now();
  db.prepare("DELETE FROM attempts WHERE expiresAt<=?").run(now);
  db.prepare(
    "INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1",
  ).run(key, now + 15 * 60 * 1000);
  const entry = db.prepare("SELECT count FROM attempts WHERE key=?").get(key);
  if (Number(entry?.count) > max)
    throw new AuthError("操作太频繁，请 15 分钟后再试。", 429);
}
export async function authRequest(
  request: Request,
  action: (body: unknown) => Promise<unknown>,
  kind: string,
) {
  try {
    const origin = request.headers.get("origin");
    const trusted = process.env.APP_ORIGIN || new URL(request.url).origin;
    if (
      origin !== trusted ||
      request.headers.get("sec-fetch-site") === "cross-site"
    )
      throw new AuthError("请求来源无效，请刷新页面后重试。", 403);
    if (!request.headers.get("content-type")?.startsWith("application/json"))
      throw new AuthError("请使用页面表单提交。", 415);
    // 不信任客户端转发 IP；采用单实例全局上限与邮箱上限。上线后替换共享限流器。
    limit(`global:${kind}`, 100);
    const reader = request.body?.getReader();
    let raw = "";
    let bytes = 0;
    if (reader) {
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 8192) {
          await reader.cancel();
          throw new AuthError("提交内容过长。", 413);
        }
        raw += decoder.decode(value, { stream: true });
      }
      raw += decoder.decode();
    }
    let input: unknown;
    try {
      input = JSON.parse(raw || "{}");
    } catch {
      throw new AuthError("提交格式不正确。");
    }
    if (
      input &&
      typeof input === "object" &&
      "email" in input &&
      typeof input.email === "string"
    )
      limit(
        `${kind}:${createHash("sha256").update(input.email.trim().toLowerCase()).digest("hex")}`,
        10,
      );
    return Response.json(await action(input), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof AuthError
            ? error.message
            : "暂时无法完成操作，请稍后重试。",
      },
      {
        status: error instanceof AuthError ? error.status : 500,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
