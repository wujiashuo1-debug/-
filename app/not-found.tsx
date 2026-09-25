import Link from "next/link";
export default function NotFound() {
  return (
    <div className="empty">
      <h2>没有找到这个页面</h2>
      <p>可能是地址有误，请返回工作台。</p>
      <Link className="btn" href="/">
        返回总览
      </Link>
    </div>
  );
}
