export default function UploadStatus({ progress, cancel }: { progress: number; cancel: () => void }) {
  return <div className="upload-status">
    <div className="inline"><span role="status">{progress < 100 ? `正在上传 ${progress}%` : "文件已传送，正在处理并保存…"}</span><button type="button" className="btn" onClick={cancel}>取消上传</button></div>
    <progress max={100} value={progress} aria-label="文件上传进度" />
    <p className="field-note">完成后请核对资料并确认提交，文件才会关联到正式报名。</p>
  </div>;
}
