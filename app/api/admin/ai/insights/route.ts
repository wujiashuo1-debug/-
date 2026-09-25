import {businessRequest} from '@/lib/recruitment/http';
import {aggregate} from '@/lib/ai/service';
export const runtime='nodejs';
export function POST(request:Request){return businessRequest(request,'admin',(user,body)=>aggregate(user,'insights',body,request.signal));}
