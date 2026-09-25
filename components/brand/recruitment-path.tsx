export default function RecruitmentPath({ compact = false }: { compact?: boolean }) {
  if (compact) return <div className="notice spaced"><p><strong>津彩 · 家+团队</strong></p><p>家+隶属于津彩，设 Amazon、Etsy、AIGC 三个项目组。符合项目需求的同学可提前入组；暂未入组的同学可先加入津彩，后续再根据参与表现与项目需求评估。</p><details><summary>了解招新与后续成长安排</summary><RecruitmentPath /></details></div>;
  return <section className="panel pad stack" aria-label="津彩与家+招新说明">
    <p className="eyebrow">A PLACE TO START. ROOM TO GROW.</p>
    <h2>先找到伙伴，再一起成长。</h2>
    <p>家+是隶属于津彩的团队，下设 Amazon（亚马逊）、Etsy 和 AIGC 三个项目组。本次招新同时面向津彩及家+项目组，填写项目意向不代表已经加入项目组。</p>
    <p><strong>提前进入项目组：</strong>负责人会结合报名资料、面试表现、能力与项目需求，邀请适合的同学提前参与相应项目组。</p>
    <p><strong>先加入津彩：</strong>暂时未进入三个项目组的同学，可由负责人确认先加入津彩，参与后续活动与实践。暂未进入项目组，不等于本次招新未通过。</p>
    <p className="field-note">后续将结合参与表现、能力成长、个人意愿和项目需求，再讨论进入家+项目组的机会，不承诺自动晋级或固定时间。请在“申请进度”查看负责人确认的当前去向；如有疑问或不同意安排，请联系负责人沟通。</p>
  </section>;
}
