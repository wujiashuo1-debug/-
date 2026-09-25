"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="empty" role="alert">
      <h2>页面暂时没有加载成功</h2>
      <p>请重试；如果问题持续，请把终端报错发给开发者。</p>
      <button className="btn" onClick={reset}>
        重新加载
      </button>
    </div>
  );
}
