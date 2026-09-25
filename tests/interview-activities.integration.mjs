import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';

// 面试活动与分组：建活动 → 拉人进池 → 分组 → 填统一/个人标准 → 打分 → 按组发通知 → 写回档案。
const dir = mkdtempSync(join(tmpdir(), 'jia-activities-'));
const listener = createServer();
await new Promise((r) => listener.listen(0, '127.0.0.1', r));
const port = listener.address().port;
await new Promise((r) => listener.close(r));
const origin = `http://localhost:${port}`, invite = randomUUID(), password = 'Original-password-123!';
let child = spawn(process.execPath, [resolve('node_modules/next/dist/bin/next'), 'start', '--port', String(port)], {
  env: { ...process.env, AUTH_DB_PATH: join(dir, 'test.sqlite'), APPLICATION_UPLOAD_DIR: join(dir, 'uploads'), APP_ORIGIN: origin, ADMIN_INVITE_CODE: invite },
  stdio: 'ignore',
});
let passed = 0;
const check = (value, label) => { assert.ok(value, label); passed++; console.log('PASS', label); };
async function api(path, body, cookie = '', requestOrigin = origin) {
  const r = await fetch(origin + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Origin: requestOrigin, Cookie: cookie }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, data: await r.json().catch(() => null), cookie: r.headers.get('set-cookie')?.split(';')[0] || '' };
}
async function register(email, role = 'student') {
  const r = await api('/api/auth/register', { name: role === 'admin' ? '负责人' : '学生', email, password, confirmPassword: password, role, inviteCode: role === 'admin' ? invite : '' });
  assert.equal(r.status, 200, '注册 ' + email);
  return r.cookie;
}
const URL_ACT = '/api/admin/interview-activities';
const TEAM = [
  { id: 't1', name: '协作配合', weight: 30, max: 5 },
  { id: 't2', name: '讨论贡献', weight: 30, max: 5 },
  { id: 't3', name: '问题解决', weight: 25, max: 5 },
  { id: 't4', name: '时间把控', weight: 15, max: 5 },
];
const SELF = ['沟通表达', '主动性', '专业基础', '学习潜力', '团队适配'].map((name, i) => ({ id: 's' + (i + 1), name, weight: 20, max: 5 }));

try {
  for (let i = 0; i < 100; i++) { try { if ((await fetch(origin + '/login')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
  const admin = await register('act-admin@example.test', 'admin');
  const student = await register('act-student@example.test');
  await api('/api/admin/workspace', { action: 'batch', batch: { name: '活动测试', startsAt: '2026-01-01', endsAt: '2099-12-31' } }, admin);
  const batchId = (await api('/api/admin/workspace', null, admin)).data.data.batches[0].id;
  const batchUrl = '/api/admin/interview-notices/batch';
  const targets = async (ids) => {
    const all = (await api('/api/admin/workspace', null, admin)).data.data.candidates;
    const revs = Object.fromEntries(all.map((c) => [c.id, c.revision]));
    return ids.map((id) => ({ id, revision: revs[id] }));
  };

  const fields = { college: '测试学院', major: '设计', className: '一班', grade: '新生', groups: 'AIGC', weeklyAvailability: '3-6小时', longTermCommitment: '是，我能坚持长期投入', motivation: '参与实践' };
  const ids = [];
  for (const [i, name] of ['甲同学', '乙同学', '丙同学'].entries()) {
    const r = await api('/api/intake', { fields: { ...fields, name, email: `act-${i}@example.test`, studentId: `ACT-00${i + 1}` }, batchId, submissionKey: randomUUID() }, admin);
    assert.equal(r.status, 200, '创建 ' + name);
    ids.push(r.data.id);
  }
  const mk = async (name, studentId) => {
    const email = `${studentId.toLowerCase()}@example.test`;
    const r = await api('/api/intake', { fields: { ...fields, name, email, studentId }, batchId, submissionKey: randomUUID() }, admin);
    assert.equal(r.status, 200, '创建 ' + name);
    return (await api('/api/admin/workspace', null, admin)).data.data.candidates.find((c) => c.id === r.data.id);
  };
  // 面试中心只处理这些状态，把三人推到「待面试」。
  for (const id of ids) {
    const c = (await api('/api/admin/workspace', null, admin)).data.data.candidates.find((v) => v.id === id);
    assert.equal((await api('/api/admin/workspace', { action: 'update', id, revision: c.revision, patch: { status: '待面试' } }, admin)).status, 200);
  }

  // ---------- 权限与入参 ----------
  check((await api(URL_ACT, null)).status === 401, '匿名不能读取面试活动');
  check((await api(URL_ACT, { action: 'create', name: 'x', batch: '活动测试' }, student)).status === 403, '学生不能创建面试活动');
  check((await api(URL_ACT, { action: 'create', name: 'x', batch: '活动测试' }, admin, 'https://other.example')).status === 403, '跨站创建面试活动被拒绝');
  check((await api(URL_ACT, { action: 'create', name: '  ', batch: '活动测试' }, admin)).status === 400, '活动必须有名称');
  check((await api(URL_ACT, { action: 'create', name: '幽灵活动', batch: '不存在的批次' }, admin)).status === 400, '活动必须挂在一个存在的批次下');

  // ---------- 建活动 ----------
  let r = await api(URL_ACT, { action: 'create', name: '9.16 晚面试', batch: '活动测试', scheduledAt: '2099-09-16T19:00', location: '教学楼 A302', instructions: '请按时到场，不用带材料。' }, admin);
  check(r.status === 200, '创建面试活动');
  let act = r.data.activity;
  check(act.revision === 0 && act.status === '筹备中', '新活动为筹备中且从 0 版开始');
  check(act.defaultTeamCriteria.length === 4 && act.defaultIndividualCriteria.length === 5, '自动带上一套可编辑的默认考核标准');
  check(act.teamWeight === 30, '组级分默认占 30%');
  const actId = act.id;

  // ---------- 拉人入池 + 分组 ----------
  const groupId = randomUUID();
  const buildGroups = (extra = {}) => [
    {
      id: groupId, name: '第 1 组', mode: 'individual', scheduledAt: '2099-09-16T19:00', location: '教学楼 A302', owner: '面试官甲', minutesPerHead: 10,
      teamCriteria: TEAM, teamScores: { t1: 5, t2: 4, t3: 3, t4: 2 }, teamComment: '讨论推进得不错',
      members: [
        { candidateId: ids[0], criteria: SELF.map((c) => ({ ...c })), scores: { s1: 4, s2: 4, s3: 4, s4: 4, s5: 4 }, comment: '表达清楚', conclusion: '通过' },
        { candidateId: ids[1], criteria: SELF.map((c) => ({ ...c })), scores: { s1: 3, s2: 3, s3: 3, s4: 3, s5: 3 }, comment: '还需观察', conclusion: '待定' },
      ],
      ...extra,
    },
  ];
  check((await api(URL_ACT, { action: 'update', id: actId, revision: 0, participantIds: ids, groups: [{ ...buildGroups()[0], members: [{ candidateId: ids[2], criteria: SELF, scores: {}, comment: '', conclusion: '' }] }] }, admin)).status === 200, '第一次保存分组');
  act = (await api(URL_ACT + '?id=' + actId, null, admin)).data.activity;
  check(act.participantIds.length === 3 && act.groups[0].members.length === 1, '参与者池与组员分别保存');

  check((await api(URL_ACT, { action: 'update', id: actId, revision: act.revision, participantIds: ids, groups: buildGroups() }, admin)).status === 200, '两个人放进同一个组');
  act = (await api(URL_ACT + '?id=' + actId, null, admin)).data.activity;
  const rev = act.revision;

  check((await api(URL_ACT, { action: 'update', id: actId, revision: rev, participantIds: [ids[0]], groups: buildGroups() }, admin)).status === 400, '小组成员必须在参与者池里');
  check((await api(URL_ACT, { action: 'update', id: actId, revision: rev, participantIds: ids, groups: [buildGroups()[0], { ...buildGroups()[0], id: randomUUID(), members: [{ candidateId: ids[0], criteria: SELF, scores: {}, comment: '', conclusion: '' }] }] }, admin)).status === 400, '同一个人不能同时出现在两个小组');
  check((await api(URL_ACT, { action: 'update', id: actId, revision: rev, participantIds: ids, groups: buildGroups({ teamScores: { t1: 9 } }) }, admin)).status === 400, '组级得分不能超过维度满分');
  check((await api(URL_ACT, { action: 'update', id: actId, revision: rev, participantIds: ids, groups: buildGroups({ teamScores: { 不存在: 1 } }) }, admin)).status === 400, '得分必须落在自己的考核标准里');
  check((await api(URL_ACT, { action: 'update', id: actId, revision: rev, participantIds: ids, groups: buildGroups({ teamCriteria: [{ id: 't1', name: '重复', weight: 50, max: 5 }, { id: 't1', name: '重复', weight: 50, max: 5 }] }) }, admin)).status === 400, '考核维度编号不能重复');
  check((await api(URL_ACT, { action: 'update', id: actId, revision: rev, participantIds: ids, groups: buildGroups({ minutesPerHead: 999 }) }, admin)).status === 400, '每人时长超出范围被拒绝');
  check((await api(URL_ACT, { action: 'update', id: actId, revision: rev + 5, participantIds: ids, groups: buildGroups() }, admin)).status === 409, '用过期版本号保存会被拒绝，避免覆盖别人的改动');

  // ---------- 按组发通知 ----------
  r = await api(URL_ACT, { action: 'notify', id: actId, groupIds: [groupId] }, admin);
  check(r.status === 200 && r.data.reports[0].published === 2, '按组发通知：组里两个人各收到一条');
  check(r.data.reports[0].results.map((x) => x.scheduledAt).join(',') === '2099-09-16T19:00,2099-09-16T19:10', '逐个单独面按「每人 10 分钟」自动排出顺序时间');
  check(r.data.reports[0].scheduledAt === '2099-09-16T19:00' && r.data.reports[0].location === '教学楼 A302', '通知报告自带本组的时间与地点，便于事后核对');
  const notified = (await api('/api/admin/workspace', null, admin)).data.data.candidates.filter((c) => [ids[0], ids[1]].includes(c.id));
  check(notified.length === 2 && notified.every((c) => c.interviews.at(-1).location === '教学楼 A302' && c.interviews.at(-1).noticeState === 'published'), '通知把组的时间地点写进了候选人档案');

  const noTime = { ...buildGroups()[0], id: randomUUID(), name: '第 2 组', scheduledAt: '', location: '', members: [{ candidateId: ids[2], criteria: SELF.map((c) => ({ ...c })), scores: {}, comment: '', conclusion: '' }] };
  check((await api(URL_ACT, { action: 'update', id: actId, revision: (await api(URL_ACT + '?id=' + actId, null, admin)).data.activity.revision, participantIds: ids, groups: [buildGroups()[0], noTime] }, admin)).status === 200, '再建一个还没排期的组');
  r = await api(URL_ACT, { action: 'notify', id: actId }, admin);
  const first1 = r.data.reports.find((x) => x.groupName === '第 1 组');
  const second2 = r.data.reports.find((x) => x.groupName === '第 2 组');
  check(r.status === 200 && first1.skipped === 2 && second2.failed === 1 && second2.results[0].message.includes('时间和地点'), '没排期的组单独报错，安排没变的组跳过，互不影响');

  // ---------- 写回档案 ----------
  let cur = (await api(URL_ACT + '?id=' + actId, null, admin)).data.activity;
  r = await api(URL_ACT, { action: 'finalise', id: actId }, admin);
  check(r.status === 200 && r.data.written === 2, '写回两位有结论的成员，没结论的自动跳过');
  cur = (await api(URL_ACT + '?id=' + actId, null, admin)).data.activity;
  check(cur.status === '已结束' && !!cur.finalisedAt, '写回后活动标记为已结束');
  const after = (await api('/api/admin/workspace', null, admin)).data.data.candidates;
  const first = after.find((c) => c.id === ids[0]), second = after.find((c) => c.id === ids[1]);
  check(first.interviews.at(-1).score === 79, '综合分按「组级 30% + 个人 70%」算出 79 分');
  check(first.interviews.at(-1).assessment.includes('统一考核标准 75') && first.interviews.at(-1).assessment.includes('个人考核标准 80'), '评语里保留两套标准各自的分数');
  check(first.interviews.at(-1).passed === true && first.status === '待二次评估', '结论「通过」的人被推进到待二次评估');
  check(second.interviews.at(-1).passed === false && second.status === '待面试', '结论「待定」只写记录、不改状态');
  check(first.interviews.at(-1).notificationId === notified.find((c) => c.id === ids[0]).interviews.at(-1).notificationId, '写回不破坏已发布的面试通知');

  const before = first.interviews.at(-1).assessment;
  await api(URL_ACT, { action: 'finalise', id: actId }, admin);
  const again = (await api('/api/admin/workspace', null, admin)).data.data.candidates.find((c) => c.id === ids[0]);
  check(again.interviews.at(-1).assessment === before, '重复写回不会把评语累加一遍');

  // ---------- 改活动信息与删除 ----------
  cur = (await api(URL_ACT + '?id=' + actId, null, admin)).data.activity;
  check((await api(URL_ACT, { action: 'update', id: actId, revision: cur.revision, name: '9.16 晚面试（改）', teamWeight: 150 }, admin)).status === 400, '权重超过 100 被拒绝');
  check((await api(URL_ACT, { action: 'update', id: actId, revision: cur.revision, name: '9.16 晚面试（改）', teamWeight: 40 }, admin)).status === 200, '可以改活动名称与权重');
  r = await api(URL_ACT, null, admin);
  check(r.data.activities.length === 1 && r.data.activities[0].name === '9.16 晚面试（改）', '活动列表反映最新名称');

  // ---------- 按已通知场次一键建活动 ----------
  const s1 = await mk('场次甲', 'SESSION-001'), s2 = await mk('场次乙', 'SESSION-002'), s3 = await mk('场次丙', 'SESSION-003');
  const one = { action: 'publish', owner: '场次负责人', instructions: '按场次测试。' };
  check((await api(batchUrl, { ...one, targets: await targets([s1.id, s2.id]), scheduledAt: '2099-08-10T19:00', location: '维度五楼' }, admin)).status === 200, '为场次测试发布第一条通知');
  check((await api(batchUrl, { ...one, targets: await targets([s3.id]), scheduledAt: '2099-08-11T19:00', location: '维度六楼' }, admin)).status === 200, '为场次测试发布第二条通知');

  const s4 = await mk('场次丁', 'SESSION-004');
  check((await api(batchUrl, { ...one, targets: await targets([s4.id]), scheduledAt: '2099-08-12T19:00', location: '维度七楼' }, admin)).status === 200, '为场次测试发布第三条通知');
  check((await api(batchUrl, { action: 'cancel', instructions: '取消测试。', targets: await targets([s4.id]) }, admin)).status === 200, '把第三条通知取消掉，用于验证不计入场次');

  r = await api(URL_ACT, { action: 'sessions' }, admin);
  const sessA = r.data.sessions.find((x) => x.scheduledAt === '2099-08-10T19:00' && x.location === '维度五楼');
  const sessB = r.data.sessions.find((x) => x.scheduledAt === '2099-08-11T19:00' && x.location === '维度六楼');
  check(r.status === 200 && !!sessA && sessA.candidateIds.length === 2, '扫描把同一时间地点的人归并成一个场次');
  check(!!sessB && sessB.candidateIds.length === 1, '另一个时间地点归并为独立场次');
  check(sessA.names.includes('场次甲') && sessA.names.includes('场次乙'), '场次里带回姓名，方便核对');
  check(!r.data.sessions.some((x) => x.candidateIds.includes(s4.id)), '已取消的通知不计入场次');
  check((await api(URL_ACT, { action: 'from-sessions', sessions: [] }, admin)).status === 400, '建活动必须先选场次');

  r = await api(URL_ACT, { action: 'from-sessions', sessions: [{ scheduledAt: sessA.scheduledAt, location: sessA.location, instructions: sessA.instructions, candidateIds: sessA.candidateIds }] }, admin);
  check(r.status === 200 && r.data.created.length === 1, '按场次建出活动');
  const made = r.data.created[0];
  check(made.name === '8.10 晚面试' && made.scheduledAt === '2099-08-10T19:00' && made.location === '维度五楼', '活动名按时间自动生成，时间地点一并带过来');
  check(made.participantIds.length === 2 && made.participantIds.includes(s1.id) && made.participantIds.includes(s2.id), '场次里的人一次带进活动，不用逐个勾选');
  check(made.groups.length === 0 && made.status === '筹备中', '新活动从空分组、筹备中开始');
  check((await api(URL_ACT, { action: 'from-sessions', sessions: [{ scheduledAt: '', location: 'x', candidateIds: [s1.id] }] }, admin)).status === 400, '没有时间的场次不能建活动');

  // ---------- 重启后仍在 ----------
  child.kill('SIGTERM');
  await new Promise((r2) => child.once('exit', r2));
  child = spawn(process.execPath, [resolve('node_modules/next/dist/bin/next'), 'start', '--port', String(port)], {
    env: { ...process.env, AUTH_DB_PATH: join(dir, 'test.sqlite'), APPLICATION_UPLOAD_DIR: join(dir, 'uploads'), APP_ORIGIN: origin, ADMIN_INVITE_CODE: invite },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(origin + '/login')).ok) break; } catch {} await new Promise((r2) => setTimeout(r2, 100)); }
  const persisted = (await api(URL_ACT + '?id=' + actId, null, admin)).data.activity;
  check(persisted.groups[0].members.length === 2 && persisted.participantIds.length === 3, '服务器重启后活动与分组结构保留');
  check((await api(URL_ACT, { action: 'delete', id: actId, revision: persisted.revision }, admin)).status === 200, '删除面试活动');
  const left = (await api(URL_ACT, null, admin)).data.activities;
  check(!left.some((a) => a.id === actId), '删除后列表里不再有它');
  check(left.some((a) => a.name === '8.10 晚面试'), '按场次建的活动重启后仍然在');
  console.log(`面试活动集成测试通过：${passed} 项。`);
} finally {
  child.kill('SIGTERM');
  await new Promise((r) => (child.exitCode !== null ? r() : child.once('exit', r)));
  rmSync(dir, { recursive: true, force: true });
}
