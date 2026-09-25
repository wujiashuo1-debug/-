import {redirect} from 'next/navigation';
import {currentUser} from '@/lib/auth/session';
export default async function Page(){const user=await currentUser();redirect(user?user.role==='admin'?'/admin':'/student':'/login');}
