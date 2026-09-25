"use client";
import { clientId } from "@/lib/client-id";
import Link from "next/link";
import { useState } from "react";
import { groups } from "@/data/groups";
import { useStore } from "./store";
import { Heading, Metric, Bar, CandidateTable, Empty, GroupTag } from "./ui";
import type { Candidate, Group } from "@/types/domain";
export function Groups({ id }: { id?: string }) {
  const { data, batch, update } = useStore();
  const [message, setMessage] = useState("");
  const cs = data.candidates.filter((c) => c.recruitmentBatch === batch);
  const group = groups.find((g) => g.id === id);
  const jincai = cs.filter(c => c.finalDecision?.result === "已加入津彩");
  if (id && !group) return <Empty text="未找到项目组" />;
  const members = group
    ? cs.filter(
        (c) =>
          c.preferredGroups.includes(group.id) || c.assignedGroup === group.id,
      )
    : [];
  return (
    <>
      <Heading
        eyebrow="FIND YOUR PEOPLE"
        title={group ? `${group.id} 项目组` : "项目分组"}
        description={
          group ? group.description : "找到共同的兴趣，也为不同的能力留出位置。"
        }
      />
      {!group ? (
        <div className="group-grid">
          {groups.map((g) => {
            const members = cs.filter(
              (c) =>
                c.preferredGroups.includes(g.id) || c.assignedGroup === g.id,
            );
            return (
              <section className="panel pad" key={g.id}>
                <GroupTag group={g.id} />
                <h2 className="spaced">{g.description}</h2>
                <div className="facts spaced">
                  {[
                    ["候选人数", members.length],
                    [
                      "待面试",
                      members.filter((c) =>
                        ["待面试", "面试中"].includes(c.status),
                      ).length,
                    ],
                    [
                      "推荐人数",
                      members.filter((c) =>
                        ["A", "B"].includes(c.recommendedLevel || ""),
                      ).length,
                    ],
                    [
                      "已录用",
                      cs.filter(
                        (c) =>
                          c.status === "已录用" && c.assignedGroup === g.id,
                      ).length,
                    ],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <p className="muted">{label}</p>
                      <h2>{value}</h2>
                    </div>
                  ))}
                </div>
                <Link href={`/admin/groups/${g.id}`} className="btn spaced">
                  查看项目组 →
                </Link>
              </section>
            );
          })}
        </div>
      ) : (
        <section className="panel">
          <CandidateTable candidates={members} />
        </section>
      )}
      {!group && <section className="panel pad stack" aria-label="津彩成员">
        <h2>津彩 · 共同成长（{jincai.length} 人）</h2>
        <p>暂未加入家+项目组、已确认加入津彩的成员。可在个人档案的“备注与决定”中调整去向；后续进入项目组时，原报名、评审和任务记录继续保留。</p>
        <CandidateTable candidates={jincai} />
        <Link className="btn" href={`/admin/candidates?status=${encodeURIComponent("已加入津彩")}`}>查看津彩成员 →</Link>
      </section>}
      <div className="section-line">
        <h2>
          AI 推荐分组 <span className="badge purple">AI 建议</span>
        </h2>
        <span className="muted">负责人确认后生效</span>
      </div>
      <div className="task-list">
        {(group ? members : cs)
          .filter((c) => c.aiEvaluation)
          .map((c) => (
            <section className="panel task-item" key={c.id}>
              <div>
                <h3>
                  <Link href={`/admin/candidates/${c.id}`}>{c.name} ↗</Link>
                </h3>
                <p>
                  主推荐 {c.aiEvaluation!.recommendedGroup} · 次推荐{" "}
                  {c.aiEvaluation!.secondaryGroup}
                </p>
                <p>
                  依据：{c.motivation}；已有经历为“{c.experience}
                  ”。需要通过小任务核验适配。
                </p>
                <p>已分配：{c.finalDecision?.result === "已加入津彩" ? "津彩" : c.assignedGroup || "暂未分配"} · 分组不代表录用</p>
              </div>
              {c.finalDecision ? <Link className="btn" href={`/admin/candidates/${c.id}`}>查看 / 调整去向</Link> : <form
                className="inline"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  if (
                    !(await update(
                      c.id,
                      { assignedGroup: String(f.get("group")) as Group },
                      "负责人确认项目分组",
                    ))
                  )
                    return;
                  setMessage(`${c.name}的项目分组已保存。`);
                }}
              >
                <select
                  aria-label={`${c.name}的项目组`}
                  name="group"
                  defaultValue={
                    c.assignedGroup || c.aiEvaluation!.recommendedGroup
                  }
                >
                  {groups.map((g) => (
                    <option key={g.id}>{g.id}</option>
                  ))}
                </select>
                <button className="btn">确认分组</button>
              </form>}
            </section>
          ))}
      </div>
      {message && (
        <p role="status" className="success spaced">
          {message}
        </p>
      )}
    </>
  );
}
export function Analytics() {
  const { data, batch } = useStore();
  const cs = data.candidates.filter((c) => c.recruitmentBatch === batch);
  const interviews = cs.filter((c) =>
    c.interviews.some((i) => i.status === "已完成"),
  );
  const pass = interviews.filter((c) => c.interviews.some((i) => i.passed));
  const hired = cs.filter((c) => c.status === "已录用");
  const rate = (a: number, b: number) =>
    b ? `${Math.round((a / b) * 100)}%` : "—";
  const distribution = (get: (c: Candidate) => string) =>
    Object.entries(
      cs.reduce<Record<string, number>>((acc, c) => {
        const k = get(c);
        acc[k] = (acc[k] || 0) + 1;
        return acc;
      }, {}),
    ).sort((a, b) => b[1] - a[1]);
  return (
    <>
      <Heading
        eyebrow="SEE THE BIGGER PICTURE"
        title="数据分析"
        description={`${batch} · 从整体分布发现下一步值得关注的地方。`}
      />
      <div className="summary-stat">
        <section className="panel"><Metric label="已加入津彩" value={cs.filter(c => c.finalDecision?.result === "已加入津彩").length} note="暂未进入家+项目组，继续参与实践" /></section>
        <section className="panel">
          <Metric label="总报名人数" value={cs.length} />
        </section>
        <section className="panel">
          <Metric
            label="项目组录用率"
            value={rate(hired.length, cs.length)}
            note={`${hired.length} 位进入项目组 / ${cs.length} 位报名`}
          />
        </section>
        <section className="panel">
          <Metric
            label="面试通过率"
            value={rate(pass.length, interviews.length)}
            note={`${pass.length} 位通过 / ${interviews.length} 位完成面试`}
          />
        </section>
      </div>
      <div className="analytics-grid spaced">
        {[
          ["各学院报名人数", distribution((c) => c.college)],
          ["各专业报名人数", distribution((c) => c.major)],
          ["各项目组报名人数", distribution((c) => c.preferredGroups[0])],
          ["推荐等级分布", distribution((c) => c.recommendedLevel || "未评审")],
          [
            "各项目组录用人数",
            groups.map((g) => [
              g.id,
              hired.filter((c) => c.assignedGroup === g.id).length,
            ]),
          ],
        ].map(([title, values]) => (
          <section className="panel pad" key={String(title)}>
            <h3>{String(title)}</h3>
            {(values as [string, number][]).map(([label, count]) => (
              <Bar
                key={label}
                label={label}
                value={count}
                max={Math.max(1, cs.length)}
                suffix=" 人"
                tone={
                  title === "推荐等级分布"
                    ? "purple"
                    : title === "各项目组录用人数"
                      ? "green"
                      : "orange"
                }
              />
            ))}
            {!(values as []).length && (
              <p className="muted spaced">该批次暂无数据</p>
            )}
          </section>
        ))}
      </div>
      <p className="notice spaced">
        统计口径：每人按第一意向方向计一次报名；录用人数按负责人最终分配组计算；面试通过率以完成过面试的候选人为分母。
      </p>
    </>
  );
}
export function Settings() {
  const { data, addBatch: saveBatch } = useStore();
  const [message, setMessage] = useState("");
  async function addBatch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const f = new FormData(form);
    const name = String(f.get("name")).trim(),
      startsAt = String(f.get("start")),
      endsAt = String(f.get("end"));
    if (!name) return;
    if (data.batches.some((b) => b.name === name)) {
      setMessage("该批次已经存在。");
      return;
    }
    if (endsAt < startsAt) {
      setMessage("结束日期不能早于开始日期。");
      return;
    }
    if (!(await saveBatch({ id: clientId(), name, startsAt, endsAt })))
      return;
    setMessage("新批次已创建，可以在页头切换。");
    form.reset();
  }
  return (
    <>
      <Heading
        eyebrow="MAKE ROOM FOR NEXT SEASON"
        title="设置"
        description="为这一次招新做好准备，也为下一次保留空间。"
      />
      <div className="two-col">
        <section className="panel pad stack">
          <h3>招新批次</h3>
          {data.batches.map((b) => (
            <div className="evidence" key={b.id}>
              <b>{b.name}</b>
              <p className="muted">
                {b.startsAt} — {b.endsAt}
              </p>
            </div>
          ))}
          <form className="stack" onSubmit={addBatch}>
            <label>
              新增批次
              <input
                className="block"
                name="name"
                required
                placeholder="例如：2028 秋季招新"
              />
            </label>
            <div className="form-grid">
              <label>
                开始日期
                <input type="date" name="start" required />
              </label>
              <label>
                结束日期
                <input type="date" name="end" required />
              </label>
            </div>
            <button className="btn">创建批次</button>
          </form>
        </section>
        <section className="panel pad prose">
          <h3>学生账号补齐</h3>
          <p>检查历史报名，为没有账号的学生开户，或关联已有账号。</p>
          <Link className="btn primary spaced" href="/admin/accounts">检查学生账号 →</Link>
          <h3 className="spaced">当前运行方式</h3>
          <p>账号、报名、评审和任务保存于服务器 SQLite 数据库。</p>
          <h3 className="spaced">真实报名资料</h3>
          <p>候选人仅来自学生报名或管理员录入。新系统请先创建招新批次，再邀请学生报名。</p>
          <h3 className="spaced">AI 服务</h3>
          <p>评审通过本机 DeepSeek Harness 执行。未配置或调用失败时会提示错误，不生成模拟结果。</p>
        </section>
      </div>
      {message && (
        <p className="notice spaced" role="status">
          {message}
        </p>
      )}
    </>
  );
}
