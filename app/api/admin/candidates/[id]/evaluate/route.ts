import {businessRequest} from '@/lib/recruitment/http';
import {evaluateCandidate} from '@/lib/ai/service';
export const runtime='nodejs';
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){const {id}=await params;return businessRequest(request,'admin',(user,body)=>evaluateCandidate(user,id,body.revision,request.signal,new URL(request.url).searchParams.get("resultOnly")!=="1"));}
