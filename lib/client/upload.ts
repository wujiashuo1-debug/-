import type { ApplicationFields, ApplicationAttachment } from "../application-fields";
import { readIntakeResponse } from "./intake-request";
export type UploadResult = { file: ApplicationAttachment; draftId: string; fields: ApplicationFields; text: string; warnings: string[] };
export type UploadOptions = { signal?: AbortSignal; onProgress?: (percent: number) => void; timeoutMs?: number };
export function uploadFile(file: File, purpose: "parse" | "attachment", options: UploadOptions = {}): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    if (!file.size) return reject(new Error("这个文件是空的，请重新选择。"));
    if (file.size > 10 * 1024 * 1024) return reject(new Error("文件不能超过 10 MB。"));
    if (purpose === "parse" && !/\.docx$/i.test(file.name)) return reject(new Error("自动填表只支持 DOCX 报名表。PDF 或图片简历请在“在线填写”下作为补充附件上传。"));
    if (!/\.(docx|pdf|png|jpe?g)$/i.test(file.name)) return reject(new Error("支持 DOCX、PDF、PNG、JPG。旧版 DOC 请先另存为 DOCX 或 PDF。"));
    if (options.signal?.aborted) return reject(new Error("已取消上传，可以重新选择文件。"));
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    const cleanup = () => options.signal?.removeEventListener("abort", abort);
    xhr.open("POST", "/api/intake/upload");
    xhr.timeout = options.timeoutMs ?? 120000;
    xhr.upload.onprogress = event => { if (event.lengthComputable) options.onProgress?.(Math.min(100, Math.round(event.loaded / event.total * 100))); };
    xhr.onload = () => { cleanup(); try { const result = readIntakeResponse<UploadResult>(xhr.status, xhr.responseText); if (!result?.file?.id || (purpose === "parse" && (!result.draftId || !result.fields))) throw new Error("上传结果不完整，请重新选择文件。填写内容仍保留。"); resolve(result); } catch (error) { reject(error); } };
    xhr.onerror = () => { cleanup(); reject(new Error("网络连接中断，上传未完成，请检查网络后重新选择文件。")); };
    xhr.ontimeout = () => { cleanup(); reject(new Error("上传或解析超时，请检查网络后重试。DOCX 已上传时，也可刷新后从“恢复未提交草稿”找回。")); };
    xhr.onabort = () => { cleanup(); reject(new Error("已取消上传，可以重新选择文件。")); };
    options.signal?.addEventListener("abort", abort, { once: true });
    const body = new FormData(); body.set("file", file); body.set("purpose", purpose);
    try { xhr.send(body); } catch { cleanup(); reject(new Error("无法开始上传，请重新选择文件。")); }
  });
}
