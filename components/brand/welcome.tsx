import Mascot from "./mascot";
export default function Welcome({ student = false }: { student?: boolean }) {
  return <section className="welcome-banner" aria-label={student ? "一起开启新旅程" : "招新寄语"}>
    <div><p className="eyebrow">A LITTLE CURIOSITY. A LOT OF POSSIBILITY.</p><h2>{student ? "让好奇心，带你走远一点。" : "新伙伴，新可能。"}</h2><p>{student ? "带着想法来，在真实的项目里找到你的热爱。" : "不只寻找一份漂亮的履历，更期待一个鲜活的你。"}</p></div>
    <div className="welcome-friends"><Mascot kind="flower" /><Mascot kind="blob" /><Mascot kind="spark" /></div>
  </section>;
}
