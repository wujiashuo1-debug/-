import { privateJson } from "@/lib/performance/private-json";
import { businessRequest } from "@/lib/recruitment/http";
import { studentNotices, readNotice, noticesVersion } from "@/lib/notifications/service";
export const runtime="nodejs";
export async function GET(request:Request) { return businessRequest(request,"student",user=>privateJson(request,user.id,`notifications:${noticesVersion(user.id)}`,()=>studentNotices(user))); }
export async function POST(request:Request) { return businessRequest(request,"student",readNotice); }
