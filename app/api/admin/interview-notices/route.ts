import { businessRequest } from "@/lib/recruitment/http";
import { adminNotices, publishInterview } from "@/lib/notifications/service";
export const runtime="nodejs";
export async function GET(request:Request) { return businessRequest(request,"admin",()=>adminNotices(new URL(request.url).searchParams.get("candidateId")||"")); }
export async function POST(request:Request) { return businessRequest(request,"admin",publishInterview); }
