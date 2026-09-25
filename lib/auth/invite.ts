import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
export interface AdminInviteService {
  verify(code: string): boolean;
}
// 后续改为哈希存储、事务消费次数的数据库实现；不暴露独立校验接口。
export const adminInviteService: AdminInviteService = {
  verify(code) {
    const expected = process.env.ADMIN_INVITE_CODE;
    if (!expected || !code) return false;
    const digest = (s: string) => createHash("sha256").update(s).digest();
    return timingSafeEqual(digest(code), digest(expected));
  },
};
