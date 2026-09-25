export async function notificationRequest<T>(url: string, body?: unknown): Promise<T> {
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),20000);
  try {
    const response=await fetch(url,{cache:body===undefined?"no-cache":"no-store",signal:controller.signal,...(body!==undefined?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});
    const value=await response.json().catch(()=>null);
    if(!response.ok||!value)throw new Error(value?.error||"通知服务暂时无法响应，请稍后刷新核对。");
    return value;
  } catch(error) {
    if(controller.signal.aborted)throw new Error("请求超时，请刷新核对通知是否已保存后再操作。");
    throw error;
  } finally {clearTimeout(timer);}
}
