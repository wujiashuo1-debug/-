import {businessRequest} from '@/lib/recruitment/http';
import {reports} from '@/lib/ai/service';
export const runtime='nodejs';
export function GET(request:Request){return businessRequest(request,'admin',()=>({reports:reports()}));}
