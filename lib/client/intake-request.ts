/** Bounded requests keep an interrupted connection from locking the form forever. */
export async function intakeRequest<T>(url: string, init: RequestInit = {}, timeoutMs = 30000): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const text = await response.text();
    return readIntakeResponse<T>(response.status, text);
  } catch (error) {
    if (controller.signal.aborted) throw new Error("请求超时，输入内容仍保留。请检查网络后重试；提交结果可先到申请进度查看。");
    if (error instanceof TypeError) throw new Error("网络连接中断，请检查网络后重试。输入内容仍保留。");
    throw error;
  } finally { clearTimeout(timeout); }
}
export function readIntakeResponse<T>(status: number, text: string): T {
  if (status === 401) throw new Error("登录已过期，请在新标签页重新登录，再回到本页重试。已填写内容仍保留。");
  if (status === 413) throw new Error("文件超过服务器的上传限制。请选择不超过 10 MB 的文件；若仍失败，请联系管理员检查上传限制。");
  if (status === 502 || status === 503 || status === 504) throw new Error("上传服务暂时不可用或响应超时，请稍后重试。已填写内容仍保留。");
  let value;
  try { value = JSON.parse(text); }
  catch { throw new Error("服务器未返回有效结果，请稍后重试或联系管理员。已填写内容仍保留。"); }
  if (status < 200 || status >= 300) throw new Error(typeof value?.error === "string" ? value.error : "操作失败，请稍后重试。");
  return value as T;
}
