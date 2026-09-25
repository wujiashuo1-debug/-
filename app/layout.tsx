import type {Metadata} from 'next';
import './globals.css';
export const metadata:Metadata={title:'津彩 · 家+团队 AI 招新管理系统',description:'认真看见每一种潜力。'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="zh-CN"><body>{children}</body></html>;}
