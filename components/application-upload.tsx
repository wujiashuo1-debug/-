"use client";

import { useRef, useState } from "react";

export default function ApplicationUpload() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function chooseFiles(files: FileList | null) {
    setMessage("");
    setError("");
    if (!files?.length) return;
    if (files.length !== 1 || !files[0].name.toLowerCase().endsWith(".docx")) {
      setError("请一次选择一份 .docx 格式的报名表。");
      return;
    }
    if (files[0].size === 0) {
      setError("这个文件是空的，请选择一份有内容的报名表。");
      return;
    }
    setFile(files[0]);
  }

  return (
    <section aria-labelledby="upload-title" className="rounded-2xl border border-[#e0e7e2] bg-white p-6 shadow-[0_8px_32px_rgba(25,43,37,0.03)] sm:p-9">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h2 id="upload-title" className="text-lg font-semibold">上传报名表</h2>
        <span className="rounded-full bg-[#eef6f0] px-3 py-1 text-sm text-[#36634b]">第一阶段 · 界面预览</span>
      </div>
      <input ref={inputRef} id="application-file" type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="sr-only" tabIndex={-1} aria-label="选择报名表" onChange={(event) => { chooseFiles(event.target.files); event.target.value = ""; }} />
      <button type="button" aria-describedby="file-help file-note" onClick={() => inputRef.current?.click()}
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); setDragging(false); chooseFiles(event.dataTransfer.files); }}
        className={`flex min-h-60 w-full flex-col items-center justify-center rounded-xl border border-dashed px-5 py-9 text-center ${dragging ? "border-[#186345] bg-[#edf6f0]" : "border-[#baccc1] bg-[#fbfdfb] hover:bg-[#f3f8f4]"}`}>
        <svg aria-hidden="true" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" className="mb-5 text-[#337254]"><path d="M12 16V3m-5 5 5-5 5 5M4 15v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5" /></svg>
        <span className="max-w-full text-base font-medium break-all">{file ? file.name : "点击选择文件，或拖拽到此处"}</span>
        <span id="file-help" className="mt-3 text-sm text-[#65766d]">支持 .docx 文件</span>
        {file && <span className="mt-2 text-sm text-[#23714f]">已选择 · 点击可更换</span>}
      </button>
      {file && <div className="mt-3 text-right"><button type="button" onClick={() => { setFile(null); setError(""); setMessage(""); }} className="text-sm text-[#65766d] underline underline-offset-4">移除文件</button></div>}
      {error && <p role="alert" className="mt-4 text-sm leading-6 text-red-700">{error}</p>}
      <p id="file-note" className="mt-5 text-sm leading-6 text-[#65766d]">当前仅预览操作流程，文件不会上传或保存。</p>
      <button type="button" onClick={() => { if (!file) { setError("请先选择一份 .docx 报名表。"); return; } setError(""); setMessage("报名表已就绪。AI 评审功能将在后续阶段开放，本次未执行评审。"); }} className="mt-6 min-h-13 w-full rounded-lg bg-[#186345] px-6 py-3.5 text-base font-medium text-white hover:bg-[#124e36]">开始 AI 评审</button>
      <div role="status" aria-live="polite">{message && <p className="mt-4 rounded-lg bg-[#eef6f0] p-4 text-sm leading-6 text-[#22583b]">{message}</p>}</div>
    </section>
  );
}
