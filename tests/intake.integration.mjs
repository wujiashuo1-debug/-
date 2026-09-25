import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
const directory = mkdtempSync(join(tmpdir(), "jia-intake-test-"));
const databasePath = join(directory, "test.sqlite");
const listener = createServer(); await new Promise(resolve => listener.listen(0, "127.0.0.1", resolve)); const port = listener.address().port; await new Promise(resolve => listener.close(resolve));
const origin = `http://localhost:${port}`;
const invite = randomUUID();
const start = () => spawn(process.execPath, [resolve("node_modules/next/dist/bin/next"), "start", "--port", String(port)], { env: { ...process.env, AUTH_DB_PATH: databasePath, APPLICATION_UPLOAD_DIR: join(directory, "files"), ADMIN_INVITE_CODE: invite, APP_ORIGIN: origin }, stdio: "ignore" });
let child = start(); let passed = 0;
function check(value, label) { assert.ok(value, label); passed++; console.log("PASS", label); }
async function ready() { for (let attempt = 0; attempt < 100; attempt++) { try { if ((await fetch(origin + "/login")).status === 200) return; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); } throw new Error("测试服务未启动"); }
async function api(path, body, cookie = "") { const response = await fetch(origin + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", Origin: origin, Cookie: cookie }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: response.status, data: await response.json() }; }
async function register(role, number) { const response = await fetch(origin + "/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ name: "隔离上传测试", email: `${role}${number}@example.test`, password: "Testing-only-123!", confirmPassword: "Testing-only-123!", role, inviteCode: role === "admin" ? invite : "" }) }); assert.equal(response.status, 200); return response.headers.get("set-cookie").split(";")[0]; }
const template = new Uint8Array(readFileSync("tests/fixtures/application-template.docx"));
function filledTemplate() {
  const files = unzipSync(template); const namespace = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const document = new DOMParser().parseFromString(strFromU8(files["word/document.xml"]), "application/xml");
  const elements = (root, tag) => Array.from(root.getElementsByTagNameNS(namespace, tag));
  const text = element => elements(element, "t").map(node => node.textContent).join("").trim();
  function paragraph(content) { const paragraph = document.createElementNS(namespace, "w:p"); const run = document.createElementNS(namespace, "w:r"); const node = document.createElementNS(namespace, "w:t"); node.textContent = content; run.appendChild(node); paragraph.appendChild(run); return paragraph; }
  const basic = { "姓名": "测试识别姓名", "学院": "测试学院", "专业": "测试专业", "班级": "测试一班", "学号": "DOCX-100", "手机": "13800000000", "微信号": "test_wechat", "邮箱（常用）": "docx@example.test", "QQ（常用）": "123456", "家乡": "测试地区" };
  for (const row of elements(document.documentElement, "tr")) { const cells = Array.from(row.childNodes).filter(node => node.localName === "tc"); for (let index = 0; index < cells.length - 1; index++) if (basic[text(cells[index])]) { const cell = cells[index + 1]; const value = basic[text(cells[index])]; while (cell.firstChild) cell.removeChild(cell.firstChild); cell.appendChild(paragraph(value)); } }
  const written = { "点击此处输入详细内容": "我希望参加真实项目并提升实践能力。", "跨境电商相关经验": "完成过一个商品调研案例", "短视频／内容创作经验": "制作过一次活动短视频", "AI／设计相关经验": "设计过活动海报", "其他项目／实习／工作经验": "无", "2. 你对 AI 工具的探索方向或想实现的想法？": "希望探索 AI 视频制作", "1. 你觉得自己最大的优点是？": "愿意复盘和主动沟通", "2. 你希望在社团中获得什么？": "希望积累实践经验", "你有什么想法／作品／计划想分享给我们？": "作品说明 https://example.com/work" };
  for (const element of elements(document.documentElement, "p")) { const value = text(element); if (written[value]) element.parentNode.insertBefore(paragraph(written[value]), element.nextSibling); }
  for (const element of elements(document.documentElement, "p")) {
    if (!/☐ 男|☐ 老生|☐ Amazon 项目组|☐ AIGC 项目组|☐ 视频拍摄|☐ ChatGPT|☐ Midjourney|☐ Runway|☐ 3小时以内|☐ 是，我能坚持长期投入|☐ 想学习跨境电商/.test(text(element))) continue;
    const checked = element.getElementsByTagNameNS("http://schemas.microsoft.com/office/word/2010/wordml", "checked")[0];
    if (checked) checked.setAttribute("w14:val", "1");
  }
  files["word/document.xml"] = strToU8(new XMLSerializer().serializeToString(document)); return zipSync(files);
}
async function upload(bytes, name, cookie, purpose = "parse", requestOrigin = origin) { const body = new FormData(); body.set("file", new Blob([bytes]), name); body.set("purpose", purpose); const response = await fetch(origin + "/api/intake/upload", { method: "POST", headers: { Origin: requestOrigin, Cookie: cookie }, body }); return { status: response.status, data: await response.json() }; }
const download = (id, cookie) => fetch(origin + "/api/files/" + id, { headers: { Cookie: cookie }, redirect: "manual" });
try {
  await ready(); const admin = await register("admin", 1), student = await register("student", 1), stranger = await register("student", 2);
  let response = await api("/api/admin/workspace", { action: "batch", batch: { name: "解析测试批次", startsAt: "2026-01-01", endsAt: "2099-12-31" } }, admin); assert.equal(response.status, 200);
  const batchId = response.data.data.batches[0].id;
  check((await upload(template, "报名表.docx", "")).status === 401, "匿名用户不能上传");
  check((await upload(template, "报名表.docx", student, "parse", "https://invalid.example")).status === 403, "跨来源上传被拒绝");
  check((await upload(strToU8("fake"), "假的.docx", student)).status === 400, "伪造 DOCX 被拒绝");
  check((await upload(new Uint8Array(10 * 1024 * 1024 + 1), "大文件.docx", student)).status >= 400, "超大文件被拒绝");
  const blank = await upload(template, "空白模板.docx", admin); assert.equal(blank.status, 200, JSON.stringify(blank.data));
  check(!blank.data.fields.name && !blank.data.fields.groups, "真实空白模板不生成姓名或未勾选的项目组");
  const imageOnly = zipSync({ "word/document.xml": strToU8('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:drawing/></w:r></w:p></w:body></w:document>') });
  const imageResume = await upload(imageOnly, "图片简历.docx", student, "attachment");
  check(imageResume.status === 200 && imageResume.data.file && !imageResume.data.draftId, "图片型 Word 简历作为附件可上传，不强制执行报名表文字识别");
  check((await upload(imageOnly, "图片报名表.docx", student, "parse")).status === 400, "图片型报名表自动识别仍给出明确错误");
  const pdfResume = await upload(strToU8("%PDF-1.4\nresume\n%%EOF"), "个人简历.pdf", student, "attachment");
  check(pdfResume.status === 200 && pdfResume.data.file.mediaType === "application/pdf", "PDF 简历作为附件正常上传");
  const filled = filledTemplate(); const parsed = await upload(filled, "已填写.docx", admin); assert.equal(parsed.status, 200, JSON.stringify(parsed.data));
  const fields = parsed.data.fields;
  check(fields.name === "测试识别姓名" && fields.studentId === "DOCX-100" && fields.email === "docx@example.test", "真实模板的基本信息自动预填");
  check(fields.gender === "男" && fields.grade === "老生", "读取 Word 复选框状态而不是静态方框字符");
  check(fields.groups.includes("Amazon") && fields.groups.includes("AIGC") && !fields.groups.includes("ETSY"), "项目组支持多选且不选中未勾选项");
  check(fields.commerceExperience === "完成过一个商品调研案例" && fields.contentExperience === "制作过一次活动短视频", "分类经历自动提取");
  check(fields.textTools.includes("ChatGPT") && fields.imageTools.includes("Midjourney") && fields.videoTools.includes("Runway"), "分类 AI 工具自动提取");
  check(fields.aiExploration === "希望探索 AI 视频制作" && fields.strengths === "愿意复盘和主动沟通", "探索方向与个人优点自动提取");
  check(fields.weeklyAvailability === "3小时以内" && fields.longTermCommitment === "是，我能坚持长期投入", "时间与长期参与选项匹配原表");
  check((await api("/api/admin/workspace", null, admin)).data.data.candidates.length === 0, "上传与解析不创建正式候选人");
  check((await api(`/api/intake/drafts/${parsed.data.draftId}`, null, admin)).status === 200, "本人可恢复未确认草稿");
  check((await api(`/api/intake/drafts/${parsed.data.draftId}`, null, student)).status === 404, "其他用户不能读取草稿");
  const body = { batchId, fields, draftId: parsed.data.draftId, submissionKey: randomUUID() };
  const saved = await api("/api/intake", body, admin); assert.equal(saved.status, 200, JSON.stringify(saved.data)); const candidateId = saved.data.id;
  check((await api("/api/intake", body, admin)).data.id === candidateId, "重复确认同一草稿只创建一次");
  const record = (await api("/api/admin/workspace", null, admin)).data.data.candidates[0];
  check(record.source === "admin_docx_upload" && record.status === "待 AI 评审" && record.originalFile.storageKey, "管理员文档确认后统一建档并保留原文件");
  check(record.applicationData.commerceExperience === fields.commerceExperience && record.preferredGroups.length === 2, "完整结构化字段进入同一 Candidate");
  let downloaded = await download(parsed.data.file.id, admin); check(downloaded.status === 200 && Buffer.compare(Buffer.from(await downloaded.arrayBuffer()), Buffer.from(filled)) === 0, "原始 DOCX 下载内容逐字节一致");
  check((await download(parsed.data.file.id, student)).status === 403, "学生不能下载管理员其他候选人的文件");
  const webFields = { ...fields, name: "网页填写姓名", studentId: "WEB-001" };
  const web = await api("/api/intake", { fields: webFields, batchId, submissionKey: randomUUID() }, student); assert.equal(web.status, 200, JSON.stringify(web.data));
  check((await api(`/api/intake/applications/${web.data.id}`, null, student)).data.attachments.length === 0, "学生网页填写无需附件即可提交");
  const attachment = await upload(template, "补充报名表.docx", student);
  const supplemental = await api("/api/intake", { batchId, draftId: attachment.data.draftId, fields: { name: "不能覆盖姓名" }, submissionKey: randomUUID() }, student);
  check(supplemental.status === 200 && supplemental.data.id === web.data.id && supplemental.data.existing, "同学生同批次再次上传关联原档案");
  const details = await api(`/api/intake/applications/${web.data.id}`, null, student);
  check(details.data.fields.name === webFields.name && details.data.source === "student_web_form", "补传文档不覆盖原信息或最初来源");
  check(details.data.attachments.length === 1 && (await download(details.data.attachments[0].id, student)).status === 200, "学生可下载自己补充的附件");
  check((await download(details.data.attachments[0].id, stranger)).status === 403, "其他学生不能下载本人附件");
  check((await api(`/api/intake/applications/${web.data.id}`, null, stranger)).status === 403, "其他学生不能读取本人完整报名");
  const stolen = await api("/api/intake", { batchId, targetId: web.data.id, fileIds: [parsed.data.file.id], submissionKey: randomUUID() }, student);
  check(stolen.status === 403, "不能把他人的文件关联到自己报名");
  const ownDoc = await upload(filled, "学生文档.docx", stranger);
  const ownFields = { ...ownDoc.data.fields, studentId: "DOCX-STUDENT-002" };
  const own = await api("/api/intake", { batchId, fields: ownFields, draftId: ownDoc.data.draftId, submissionKey: randomUUID(), role: "admin", userId: "forged" }, stranger);
  assert.equal(own.status, 200, JSON.stringify(own.data));
  check((await api(`/api/intake/applications/${own.data.id}`, null, stranger)).data.source === "student_docx_upload", "学生文档入口由服务器决定来源与身份");
  const manual = await api("/api/intake", { batchId, fields: { ...fields, studentId: "MANUAL-003" }, submissionKey: randomUUID() }, admin);
  check(manual.status === 200 && (await api(`/api/intake/applications/${manual.data.id}`, null, admin)).data.source === "admin_manual", "管理员手动录入使用统一字段与数据体系");
  check((await api("/api/intake", { batchId, fields, submissionKey: randomUUID() }, admin)).status === 409, "管理员重复学号提示核对原档案");
  const expired = await upload(template, "将过期.docx", student); const db = new DatabaseSync(databasePath); db.prepare("UPDATE application_drafts SET expiresAt=0 WHERE id=?").run(expired.data.draftId); db.close();
  check((await api(`/api/intake/drafts/${expired.data.draftId}`, null, student)).status === 404, "过期草稿无法恢复");
  child.kill("SIGTERM"); await new Promise(resolve => child.once("exit", resolve)); child = start(); await ready();
  check((await api("/api/admin/workspace", null, admin)).data.data.candidates.length === 4, "四种入口统一存储，重启后无重复候选人");
  check((await download(parsed.data.file.id, admin)).status === 200, "重启后原始文件仍可下载");
  console.log(`报名录入测试通过：${passed} 项。`);
} finally { if (child.exitCode === null) { child.kill("SIGTERM"); await new Promise(resolve => child.once("exit", resolve)); } rmSync(directory, { recursive: true, force: true }); }
