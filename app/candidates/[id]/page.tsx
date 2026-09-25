import {requireAdmin} from '@/lib/auth/authorization';
import {redirect} from 'next/navigation';
export default async function Page({params}:{params:Promise<{id:string}>}){await requireAdmin();const {id}=await params;redirect(`/admin/candidates/${id}`);}
