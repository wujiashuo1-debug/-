import "server-only";
import { currentUser } from "@/lib/auth/session";
import type { User } from "@/types/auth";
export class BusinessError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export async function businessRequest(
  request: Request,
  role: User["role"],
  handler: (
    user: User,
    body: Record<string, unknown>,
  ) => unknown | Promise<unknown>,
) {
  try {
    const user = await currentUser();
    if (!user) throw new BusinessError("登录已过期，请重新登录。", 401);
    if (user.role !== role)
      throw new BusinessError("没有权限执行此操作。", 403);
    let body: Record<string, unknown> = {};
    if (request.method !== "GET") {
      if (
        request.headers.get("origin") !==
          (process.env.APP_ORIGIN || new URL(request.url).origin) ||
        request.headers.get("sec-fetch-site") === "cross-site"
      )
        throw new BusinessError("请求来源无效。", 403);
      if (!request.headers.get("content-type")?.startsWith("application/json"))
        throw new BusinessError("提交格式不正确。");
      let raw = "",
        length = 0;
      const reader = request.body?.getReader();
      if (reader) {
        const decode = new TextDecoder();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          length += value.length;
          if (length > 250000) {
            await reader.cancel();
            throw new BusinessError("提交内容过长。", 413);
          }
          raw += decode.decode(value, { stream: true });
        }
        raw += decode.decode();
      }
      let value;
      try {
        value = JSON.parse(raw);
      } catch {
        throw new BusinessError("提交格式不正确。");
      }
      if (!value || typeof value !== "object" || Array.isArray(value))
        throw new BusinessError("提交格式不正确。");
      body = value;
    }
    const result = await handler(user, body);
    if (result instanceof Response) return result;
    return Response.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof BusinessError ? e.message : "保存暂时失败，请稍后重试。",
      },
      {
        status: e instanceof BusinessError ? e.status : 500,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
