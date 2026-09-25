"use client";
import { displayDate } from "@/lib/dates";
import Link from "next/link";
import Welcome from "@/components/brand/welcome";
import { AIPanel } from "./ai-panel";
import { groups } from "@/data/groups";
import { useStore } from "./store";
import { Heading, Metric, CandidateTable, Bar, groupClass } from "./ui";
export default function Dashboard() {
  const { data, batch } = useStore();
  const cs = data.candidates.filter((c) => c.recruitmentBatch === batch);
  const count = (s: string) => cs.filter((c) => c.status === s).length;
  return (
    <>
      <Heading
        eyebrow="A NEW SEASON, NEW POSSIBILITIES"
        title="每一种潜力，都值得被看见。"
        description="从第一份报名，到并肩做成一件事。在这里，找到下一位同行者。"
      >
        <Link href="/admin/candidates/new" className="btn primary">
          ＋ 录入报名表
        </Link>
      </Heading>
      <Welcome />
      <div className="section-line">
        <h2>{batch || "请先在设置中创建招新批次"}</h2>
        <span className="muted">一起发现，适合团队的新伙伴</span>
      </div>
      <div className="metrics">
        {[
          ["总报名人数", cs.length, "当前批次"],
          [
            "待 AI 评审",
            count("待 AI 评审") + count("已录入"),
            "等待阅读与理解",
          ],
          ["待面试", count("待面试") + count("面试中"), "让交流更有准备"],
          [
            "已通过人数",
            cs.filter((c) => c.interviews.some((i) => i.passed)).length,
            "面试通过",
          ],
          ["待观察", count("待观察"), "给潜力一点时间"],
          ["项目组已录用", count("已录用"), "加入家+项目组"],
          ["已加入津彩", cs.filter(c => c.finalDecision?.result === "已加入津彩").length, "参与实践，持续成长"],
        ].map(([label, value, note]) => (
          <Metric
            key={label}
            label={String(label)}
            value={value}
            note={String(note)}
          />
        ))}
      </div>
      <AIPanel kind="insights" candidates={cs} batch={batch} />
      <div className="section-line">
        <h2>三个方向，无限可能</h2>
        <Link href="/admin/groups">查看项目分组 ↗</Link>
      </div>
      <div className="group-grid">
        {groups.map((g, i) => {
          const members = cs.filter((c) => c.preferredGroups.includes(g.id));
          return (
            <Link
              href={`/admin/groups/${g.id}`}
              key={g.id}
              className={`group-card group-${groupClass(g.id)}`}
            >
              <div className="group-card-top">
                <span className={`group-mark ${groupClass(g.id)}`}>
                  {["E", "a", "✳"][i]}
                </span>
                <span>↗</span>
              </div>
              <h2>
                {g.id} <span>项目组</span>
              </h2>
              <p>{g.description}</p>
              <div className="group-numbers">
                <strong>
                  {members.length}
                  <small>报名人数</small>
                </strong>
                <div>
                  <b>
                    {
                      members.filter(
                        (c) =>
                          c.recommendedLevel === "A" ||
                          c.recommendedLevel === "B",
                      ).length
                    }
                  </b>
                  <small>值得进一步了解</small>
                </div>
              </div>
              <Bar
                label="占本批次报名"
                value={
                  cs.length ? Math.round((members.length / cs.length) * 100) : 0
                }
                tone={groupClass(g.id)}
              />
            </Link>
          );
        })}
      </div>
      <div className="dashboard-bottom">
        <section className="panel">
          <div className="panel-heading">
            <h2>最近候选人</h2>
            <Link href="/admin/candidates">查看全部 ↗</Link>
          </div>
          <CandidateTable
            candidates={[...cs]
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
              .slice(0, 5)}
          />
        </section>
        <section className="panel activity-panel">
          <div className="panel-heading">
            <h2>最近活动</h2>
            <span className="muted">本批次</span>
          </div>
          <div className="timeline">
            {data.activities
              .filter((a) => cs.some((c) => c.id === a.candidateId))
              .slice(0, 5)
              .map((a) => (
                <Link href={`/admin/candidates/${a.candidateId}`} key={a.id}>
                  <i />
                  <div>
                    <p>{a.action}</p>
                    <small>
                      {displayDate(a.createdAt)} · {a.actor}
                    </small>
                  </div>
                </Link>
              ))}
            {!cs.length && <p className="muted">暂无活动</p>}
          </div>
          <p className="activity-note">
            每一次认真了解，
            <br />
            都让团队更近一步。
          </p>
        </section>
      </div>
    </>
  );
}
