import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
const directory = mkdtempSync(join(tmpdir(), "jia-auth-test-"));
const control=join(directory,'harness-mode.txt');writeFileSync(control,'valid');
const fixture=join(directory,'harness-fixture.mjs');writeFileSync(fixture,readFileSync('tests/fixtures/harness-wire.mjs','utf8').replace("'__CONTROL_PATH__'",JSON.stringify(control)));
const dbPath = join(directory, "test.sqlite");
const invite = randomBytes(32).toString("hex");
const password = "Test-only!" + randomBytes(16).toString("hex");
const listener = createServer();
await new Promise((r) => listener.listen(0, "127.0.0.1", r));
const port = listener.address().port;
await new Promise((r) => listener.close(r));
const origin = `http://localhost:${port}`;
const startServer = () =>
  spawn(
    process.execPath,
    [
      resolve("node_modules/next/dist/bin/next"),
      "start",
      "--port",
      String(port),
    ],
    {
      env: {
        ...process.env,
        AUTH_DB_PATH: dbPath,
        DEEPSEEK_HARNESS_CLI_PATH: fixture,
        DEEPSEEK_HARNESS_MODEL:'fixture-model',
        DEEPSEEK_HARNESS_TIMEOUT_MS:'1500',
        ADMIN_INVITE_CODE: invite,
        APP_ORIGIN: origin,
      },
      stdio: "ignore",
    },
  );
let child = startServer();
let passed = 0;
function ok(value, label) {
  assert.ok(value, label);
  passed++;
  console.log("PASS", label);
}
async function post(route, body, cookie = "", requestOrigin = origin) {
  return fetch(origin + "/api/auth/" + route, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: requestOrigin,
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
    redirect: "manual",
  });
}
async function page(path, cookie = "") {
  return fetch(origin + path, {
    headers: cookie ? { Cookie: cookie } : {},
    redirect: "manual",
  });
}
function cookie(r) {
  return r.headers.get("set-cookie")?.split(";")[0] || "";
}
const student = {
  name: "测试学生",
  email: "student@example.test",
  password,
  confirmPassword: password,
  role: "student",
};
async function ready() {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await page("/login")).status === 200) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("测试服务器未启动");
}
async function api(path, body, session) {
  const r = await fetch(origin + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
      ...(session ? { Cookie: session } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, body: await r.json() };
}
const adminPath = "/api/admin/workspace",
  studentPath = "/api/student/workspace";
try {
  await ready();
  const a = await post("register", {
    ...student,
    name: "管理员测试",
    email: "admin@example.test",
    role: "admin",
    inviteCode: invite,
  });
  const ac = cookie(a);
  assert.equal(a.status, 200);
  const s = await post("register", student);
  const sc = cookie(s);
  assert.equal(s.status, 200);
  const other = await post("register", {
    ...student,
    name: "另一位学生",
    email: "other@example.test",
  });
  const oc = cookie(other);
  assert.equal(other.status, 200);
  ok((await api(adminPath, null, sc)).status === 403, "学生不能读取管理员数据");
  ok(
    (await api(studentPath, null, "")).status === 401,
    "匿名用户不能读取业务数据",
  );
  ok(
    (await api(studentPath, null, ac)).status === 403,
    "管理员不能冒充学生调用接口",
  );
  ok((await api(adminPath,null,ac)).body.data.candidates.length===0,"空数据库不会自动生成候选人");
  ok((await api(adminPath,{action:'importLegacy',candidates:[]},ac)).status===400,"禁止导入旧演示数据");
  const localDay = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
  }).format(new Date());
  const end = "2099-12-31";
  let r = await api(
    adminPath,
    {
      action: "batch",
      batch: { name: "闭环测试批次", startsAt: localDay, endsAt: end },
    },
    ac,
  );
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const batch = r.body.data.batches.find((b) => b.name === "闭环测试批次");
  const application = {
    batchId: batch.id,
    college: "测试学院",
    major: "测试专业",
    className: "测试一班",
    studentId: "TEST-001",
    grade: "2026级",
    group: "AIGC",
    motivation: "希望与团队做出有价值的作品",
    experience: "独立完成过三张活动海报",
    weeklyAvailability: "6–10 小时",
    longTermCommitment: "至少一个学期",
    userId: "forged-owner",
    status: "已录用",
    role: "admin",
    name: "伪造姓名",
  };
  r = await api("/api/student/applications", application, sc);
  ok(r.status === 200, "学生在线报名保存到服务器");
  let publicRecord = r.body.applications[0];
  const id = publicRecord.id;
  ok(
    publicRecord.status === "待 AI 评审" && publicRecord.name === "测试学生",
    "报名状态与身份由服务器决定",
  );
  ok(
    (await api("/api/student/applications", application, sc)).status === 409,
    "同一学生同批次重复报名被拒绝",
  );
  ok(
    (await api(studentPath, null, oc)).body.applications.length === 0,
    "其他学生看不到报名资料",
  );
  let admin = (await api(adminPath, null, ac)).body.data;
  let record = admin.candidates.find((c) => c.id === id);
  ok(
    record && !record.isDemo && record.userId !== "forged-owner",
    "管理员收到账号关联的新报名",
  );
  async function update(patch, revision = record.revision) {
    const response = await api(
      adminPath,
      { action: "update", id, revision, patch, label: "闭环集成测试" },
      ac,
    );
    if (response.status === 200) {
      admin = response.body.data;
      record = admin.candidates.find((c) => c.id === id);
    }
    return response;
  }
  const evalPath=`/api/admin/candidates/${id}/evaluate`;
  ok((await api(evalPath,{revision:record.revision},sc)).status===403,'学生不能调用评审接口');
  ok((await update({overallScore:99})).status===400,'前端不能伪造 AI 分数');
  ok((await update({aiEvaluation:{score:99},evaluations:[]})).status===400,'前端不能伪造 AI 结果');
  for(const mode of ['json','bad-score','verified','extra','missing','empty','auth','exit','timeout']) {
    writeFileSync(control,mode);
    const failed=await api(evalPath,{revision:record.revision},ac);
    ok(failed.status>=400,`AI ${mode} 错误友好拒绝`);
    const stored=(await api(adminPath,null,ac)).body.data.candidates.find(c=>c.id===id);
    assert.equal(stored.aiEvaluation,null);
    assert.equal(stored.status,'待 AI 评审');
  }
  writeFileSync(control,'slow');
  const pending=api(evalPath,{revision:record.revision},ac);
  await new Promise(r=>setTimeout(r,150));
  ok((await api(evalPath,{revision:record.revision},ac)).status===429,'重复评审请求被限制');
  assert.equal((await update({managerNotes:'更新资料'})).status,200);
  ok((await pending).status===409,'评审中档案更新不会保存过期结果');
  writeFileSync(control,'valid');
  const evaluated=await api(evalPath,{revision:record.revision},ac);
  assert.equal(evaluated.status,200,JSON.stringify(evaluated.body));
  record=evaluated.body.data.candidates.find(c=>c.id===id);
  ok(record.aiEvaluation.provider==='deepseek-harness'&&!!record.aiEvaluation.analysis,'结构化评审经服务器保存');
  ok(record.aiEvaluation.model==='fixture-model'&&!!record.aiEvaluation.requestId,'评审记录包含模型和请求编号');
  ok((await api('/api/admin/ai/insights',{batch:batch.name},ac)).status===400, '人数不足不生成假洞察');
  assert.equal((await update({interviews:[{id:'interview-test',scheduledAt:'2099-01-01T10:00',owner:'负责人',status:'已完成',notes:'',answers:'面试后补充的具体实践过程',assessment:'需要任务验证',score:70,additionalNotes:'',passed:true}],status:'待二次评估'})).status,200);
  const secondReview=await api(evalPath,{revision:record.revision},ac);
  assert.equal(secondReview.status,200,JSON.stringify(secondReview.body));
  record=secondReview.body.data.candidates.find(c=>c.id===id);
  ok(record.evaluations.length===2&&record.status==='待试任务','二次评估保存历史并进入试任务阶段');
  const task = {
    id: randomBytes(16).toString("hex"),
    name: "创意海报试任务",
    description: "提交方案、作品链接和过程复盘",
    group: "AIGC",
    publishedAt: localDay,
    dueAt: end,
    status: "未开始",
    result: "",
    assessment: "",
    aiAssessment: "",
  };

  let result = await update({
    status: "待试任务",
    managerNotes: "PRIVATE-MANAGER-NOTES",
  });
  assert.equal(result.status, 200);
  result = await update({ tasks: [task] });
  ok(result.status === 200, "管理员分配试任务成功");
  let workspace = (await api(studentPath, null, sc)).body;
  let st = workspace.applications[0].tasks[0];
  ok(
    st.name === task.name && st.description === task.description,
    "学生看到分配任务、要求和截止日期",
  );
  ok(
    !JSON.stringify(workspace).includes("PRIVATE-MANAGER-NOTES") &&
      !("overallScore" in workspace.applications[0]),
    "学生响应不包含内部备注和分数",
  );
  const taskPath = "/api/student/tasks/" + task.id;
  ok(
    (
      await api(
        taskPath,
        { action: "submit", revision: st.revision, result: "冒领", links: [] },
        oc,
      )
    ).status === 404,
    "学生不能提交他人的任务",
  );
  ok(
    (
      await api(
        taskPath,
        {
          action: "draft",
          revision: st.revision,
          result: "草稿",
          links: ["javascript:alert(1)"],
        },
        sc,
      )
    ).status === 400,
    "危险链接协议被拒绝",
  );
  r = await api(
    taskPath,
    {
      action: "draft",
      revision: st.revision,
      result: "第一版方案草稿",
      links: ["https://example.com/work"],
    },
    sc,
  );
  ok(r.status === 200, "学生任务草稿保存");
  st = r.body.applications[0].tasks[0];
  let fromOtherSession = await post("login", {
    email: student.email,
    password,
  });
  let newCookie = cookie(fromOtherSession);
  ok(
    (await api(studentPath, null, newCookie)).body.applications[0].tasks[0]
      .result === "第一版方案草稿",
    "另一登录会话读取同一服务器草稿",
  );
  const stale = record.revision;
  r = await api(
    taskPath,
    {
      action: "submit",
      revision: st.revision,
      result: "完整海报方案与复盘",
      links: ["https://example.com/work"],
      status: "已完成",
      assessment: "伪造通过",
    },
    sc,
  );
  ok(r.status === 200, "学生正式提交成果");
  st = r.body.applications[0].tasks[0];
  ok(
    st.status === "已提交" && st.assessment === "",
    "学生无法伪造完成状态和评价",
  );
  ok(
    (
      await api(
        taskPath,
        {
          action: "submit",
          revision: st.revision,
          result: "重复提交",
          links: [],
        },
        sc,
      )
    ).status === 409,
    "提交后锁定成果，防止重复覆盖",
  );
  ok(
    (
      await update(
        { tasks: [{ ...task, status: "已完成", assessment: "旧页面评价" }] },
        stale,
      )
    ).status === 409,
    "旧管理员页面不能覆盖学生的新提交",
  );
  record = (await api(adminPath, null, ac)).body.data.candidates.find(
    (c) => c.id === id,
  );
  let t = record.tasks[0];
  ok(
    t.result === "完整海报方案与复盘" &&
      t.links[0] === "https://example.com/work",
    "管理员读取学生原文与作品链接",
  );
  ok(
    (await update({ tasks: [{ ...t, result: "被管理员覆盖" }] })).status ===
      400,
    "管理员不能改写学生提交原文",
  );
  result = await update({
    tasks: [
      {
        ...t,
        status: "进行中",
        returnReason: "请补充两种配色方案",
        assessment: "PRIVATE-DRAFT-ASSESSMENT",
      },
    ],
  });
  ok(result.status === 200, "管理员退回修改");
  st = (await api(studentPath, null, sc)).body.applications[0].tasks[0];
  ok(
    st.returnReason === "请补充两种配色方案" && st.assessment === "",
    "学生只看到修改建议，不看到未发布评价",
  );
  r = await api(
    taskPath,
    {
      action: "submit",
      revision: st.revision,
      result: "已补充两种配色和对比说明",
      links: ["https://example.com/revision"],
    },
    sc,
  );
  ok(
    r.status === 200 &&
      r.body.applications[0].tasks[0].submissions.length === 2,
    "再次提交并保留两个历史版本",
  );
  record = (await api(adminPath, null, ac)).body.data.candidates.find(
    (c) => c.id === id,
  );
  t = record.tasks[0];
  result = await update({
    tasks: [
      {
        ...t,
        status: "已完成",
        assessment: "作品完整，改进说明清楚",
        aiAssessment: "PRIVATE-AI-TASK-NOTE",
      },
    ],
  });
  ok(
    result.status === 200 && record.status === "待最终决定",
    "完成评价后进入最终决定",
  );
  workspace = (await api(studentPath, null, sc)).body;
  ok(
    workspace.applications[0].tasks[0].assessment ===
      "作品完整，改进说明清楚" &&
      !JSON.stringify(workspace).includes("PRIVATE-AI"),
    "学生看到已发布反馈，内部 AI 分析保持私有",
  );
  result = await update({
    finalDecision: {
      result: "已录用",
      group: "AIGC",
      reason: "PRIVATE-FINAL-REASON",
      decidedAt: new Date().toISOString(),
    },
  });
  ok(result.status === 200, "管理员确认录用");
  workspace = (await api(studentPath, null, sc)).body;
  ok(
    workspace.applications[0].decision.result === "已录用" &&
      !JSON.stringify(workspace).includes("PRIVATE-FINAL"),
    "学生进度显示最终结果，不泄露内部理由",
  );
  ok(
    (
      await api(
        taskPath,
        {
          action: "draft",
          revision: record.revision,
          result: "篡改已完成任务",
          links: [],
        },
        sc,
      )
    ).status === 409,
    "已完成任务不能再次修改",
  );
  r = await api(adminPath, { action: "resetDemo" }, ac);
  ok(r.status === 400, "正式系统拒绝恢复演示数据");
  ok((await api(adminPath, null, ac)).body.data.candidates.length === 1, "只有真实报名记录");
  const newIds=[];
  for(let i=0;i<2;i++){
    const created=await api(adminPath,{action:'add',candidate:{...record,applicationData:undefined,studentId:`MANUAL-${i}`,name:`隔离测试录入${i}`,aiEvaluation:{score:100},overallScore:100}},ac);
    assert.equal(created.status,200,JSON.stringify(created.body));newIds.push(created.body.id);
    const value=created.body.data.candidates.find(c=>c.id===created.body.id);
    ok(value.aiEvaluation===null&&value.overallScore===null&&value.source==='admin_manual','手动录入不接受附带伪造评价');
  }
  const compared=await api('/api/admin/ai/compare',{batch:batch.name,ids:[id,newIds[0]]},ac);
  ok(compared.status===200&&compared.body.report.analysis.candidates.length===2,'多人对比通过统一 Harness Provider 并持久化');
  const insight=await api('/api/admin/ai/insights',{batch:batch.name},ac);
  ok(insight.status===200&&insight.body.report.candidateIds.length===3,'足量真实来源报名可生成并保存洞察');
  ok((await api('/api/admin/ai/reports',null,sc)).status===403,'学生不能读取管理员 AI 报告');
  child.kill("SIGTERM");
  await new Promise((resolve) => child.once("exit", resolve));
  child = startServer();
  await ready();
  const afterRestart=(await api(adminPath,null,ac)).body.data.candidates.find(c=>c.id===id);
  ok(!!afterRestart.aiEvaluation?.analysis,'重启后真实评审结构仍然保留');
  ok((await api('/api/admin/ai/reports',null,ac)).body.reports.length===2,'重启后对比和洞察仍然保留');
  workspace = (await api(studentPath, null, sc)).body;
  ok(
    workspace.applications[0].decision.result === "已录用" &&
      workspace.applications[0].tasks[0].submissions.length === 2,
    "服务器重启后申请结果和任务历史仍然保留",
  );
  console.log(`双端闭环测试通过：${passed} 项。`);
} finally {
  child.kill("SIGTERM");
  await new Promise((r) =>
    child.exitCode !== null ? r() : child.once("exit", r),
  );
  rmSync(directory, { recursive: true, force: true });
}
