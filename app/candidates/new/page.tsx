import {requireAdmin} from '@/lib/auth/authorization';
import {redirect} from 'next/navigation';
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){await requireAdmin();const input=await searchParams;const query=new URLSearchParams();for(const [k,v] of Object.entries(input)){if(Array.isArray(v))v.forEach(x=>query.append(k,x));else if(v)query.set(k,v);}redirect('/admin/candidates/new'+(query.size?'?'+query.toString():''));}
