import 'server-only';
import {harnessRun} from './harness-runtime.mjs';
import {BusinessError} from '@/lib/recruitment/http';
export async function generate(prompt:string,signal?:AbortSignal){
 if(prompt.length>180000)throw new BusinessError('报名内容较多，请减少本次分析的人数。',413);
 try{return await harnessRun(prompt,{signal});}catch(e){
 const code=e&&typeof e==='object'&&'code' in e?String(e.code):'UNKNOWN';
 const requestId=crypto.randomUUID();console.error(JSON.stringify({service:'deepseek-harness',requestId,code}));
 const message=code==='NOT_CONFIGURED'?'尚未配置本机 Harness，请联系管理员检查服务器配置。':code==='TIMEOUT'?'AI 评审超时，请稍后重试。':code==='AUTH'?'Harness 凭据缺失或无效，请在本机 Harness 检查模型凭据。':code==='QUOTA'?'模型额度不足或请求过于频繁，请检查额度后重试。':code==='MODEL_NOT_FOUND'?'模型不存在或当前账号无权访问，请检查 Harness 模型配置。':code==='NETWORK'?'连接模型服务失败，请检查网络后重试。':code==='START_FAILED'?'无法启动本机 Harness，请检查安装路径。':code==='CANCELLED'?'评审已取消。':'AI 调用失败，请检查 Harness 的模型、凭据、网络或额度后重试。';
 throw new BusinessError(`${message}（错误编号：${requestId}；${code}）`,503);
 }
}
