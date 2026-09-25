import { unzipSync, strFromU8 } from "fflate";
import { DOMParser, type Element, type Node } from "@xmldom/xmldom";
import { applicationChoices, applicationLabels, type ApplicationFields } from "@/lib/application-fields";
const wordNamespace = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
function descendants(element: Element, name: string): Element[] {
  return Array.from(element.getElementsByTagNameNS(wordNamespace, name));
}
function nodeText(node: Node): string {
  if (node.nodeType !== 1) return "";
  const element = node as Element;
  if (element.localName === "t") return element.textContent || "";
  if (["tab", "br", "cr"].includes(element.localName || "")) return "\n";
  if (element.localName === "sdt") {
    const checked = element.getElementsByTagNameNS("http://schemas.microsoft.com/office/word/2010/wordml", "checked")[0];
    if (checked) return ["1", "true"].includes(checked.getAttribute("w14:val") || "") ? "☑" : "☐";
  }
  return Array.from(element.childNodes).map(nodeText).join("") + (element.localName === "p" ? "\n" : "");
}
function clean(value: string) {
  return value.replace(/点击此处输入详细内容|点击或点击此处输入文字。?|单击或点击此处输入文字。?/g, "").replace(/[\u200b\u00a0]/g, " ").trim();
}
function selected(text: string, choices: string[]) {
  return choices.filter(choice => {
    const escaped = choice.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("[☑☒✓✔]\\s*" + escaped.replace(/／/g, "[／/]"), "i").test(text);
  });
}
export function parseDocx(bytes: Uint8Array): { fields: ApplicationFields; text: string; warnings: string[] } {
  if (bytes.length > 10 * 1024 * 1024) throw new Error("报名表不能超过 10 MB。");
  let archive: ReturnType<typeof unzipSync>;
  try {
    let count = 0;
    archive = unzipSync(bytes, { filter: file => {
      if (++count > 2000 || file.originalSize > 30 * 1024 * 1024) throw new Error("文档内容过大。");
      return file.name === "word/document.xml" && file.originalSize <= 8 * 1024 * 1024;
    } });
  } catch { throw new Error("无法读取 DOCX，请确认文件完整且不是加密文档。"); }
  if (!archive["word/document.xml"]) throw new Error("这不是有效的 DOCX 报名表。");
  const xml = strFromU8(archive["word/document.xml"]);
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("文档包含不支持的 XML 内容。");
  const document = new DOMParser({ onError: () => { throw new Error("文档 XML 损坏。"); } }).parseFromString(xml, "application/xml");
  if (!document.documentElement) throw new Error("文档内容为空。");
  const text = clean(nodeText(document.documentElement));
  if (text.length > 120000) throw new Error("报名表文字过长，请删除无关内容。");
  if (!text) throw new Error("未识别到文字。图片或扫描件请改用手动录入。");
  const fields: ApplicationFields = {};
  const aliases: Record<string, string[]> = {
    name: ["姓名"], gender: ["性别"], college: ["学院"], major: ["专业"], className: ["班级"], studentId: ["学号"],
    phone: ["手机", "电话"], wechat: ["微信号", "微信"], email: ["邮箱（常用）", "邮箱"], qq: ["QQ（常用）", "QQ"], hometown: ["家乡", "生源地"], grade: ["年级"],
  };
  const basicLabels = new Set(Object.values(aliases).flat());
  for (const row of descendants(document.documentElement, "tr")) {
    const cells = Array.from(row.childNodes).filter(node => node.nodeType === 1 && (node as Element).localName === "tc") as Element[];
    const values = cells.map(cell => clean(nodeText(cell)));
    for (const [key, names] of Object.entries(aliases)) {
      const index = values.findIndex(value => names.includes(value));
      if (index >= 0 && values[index + 1] && !basicLabels.has(values[index + 1])) fields[key] = values[index + 1];
    }
  }
  const lines = text.split(/\n/).map(clean).filter(Boolean);
  const markers: [string, RegExp][] = [
    ["motivation", /你为什么想加入/], ["groups", /你最感兴趣的项目组/], ["skills", /你具备哪些能力/],
    ["experienceHeading", /你是否有相关经验/], ["commerceExperience", /^跨境电商相关经验/], ["contentExperience", /^短视频[／/]内容创作经验/],
    ["designExperience", /^AI[／/]设计相关经验/], ["otherExperience", /^其他项目[／/]实习[／/]工作经验/],
    ["toolsHeading", /你常用或了解哪些.*AI.*工具/], ["textTools", /^文本类$/], ["imageTools", /^图像类$/], ["videoTools", /^视频类$/], ["otherTools", /^其他工具$/],
    ["aiExploration", /你对 AI 工具的探索方向/], ["strengths", /你觉得自己最大的优点/], ["expectations", /你希望在社团中获得什么/],
    ["weeklyAvailability", /每周可投入多少时间/], ["longTermCommitment", /你能长期坚持参与/], ["additionalNotes", /你有什么想法[／/]作品[／/]计划/],
    ["end", /想法不设限|加入我们，一起|报名截止时间|扫码加入|建议文件命名/],
  ];
  const sections: Record<string, string[]> = {};
  let active = "";
  for (const line of lines) {
    const marker = markers.find(([, pattern]) => pattern.test(line));
    if (marker) { active = marker[0]; sections[active] ||= []; const tail = line.split(/[:：]/).slice(1).join("：").trim(); if (tail) sections[active].push(tail); continue; }
    if (/^0[1-6]\s/.test(line)) { active = ""; continue; }
    if (active) (sections[active] ||= []).push(line);
  }
  for (const [key, content] of Object.entries(sections)) {
    if (!(key in applicationLabels)) continue;
    const value = content.join("\n");
    if (key in applicationChoices) fields[key] = selected(value, applicationChoices[key]).join("、");
    else fields[key] = clean(content.filter(line => !/[☐☑☒]/.test(line) && !/^可填写文字、链接/.test(line)).join("\n"));
  }
  fields.motivationReasons = selected((sections.motivation || []).join("\n"), applicationChoices.motivationReasons).join("、");
  for (const key of ["gender", "grade"]) if (fields[key] && /[☐☑☒]/.test(fields[key])) fields[key] = selected(fields[key], applicationChoices[key]).join("、");
  for (const [key, names] of Object.entries(aliases)) if (!fields[key]) {
    for (const line of lines) { const name = names.find(label => line.startsWith(label + "：") || line.startsWith(label + ":")); if (name) fields[key] = clean(line.slice(name.length + 1)); }
  }
  const links = (fields.additionalNotes || "").match(/https?:\/\/[^\s<>]+/g) || [];
  fields.workLinks = links.join("\n");
  const recognized = Object.values(fields).filter(Boolean).length;
  return { fields, text, warnings: ["解析结果只是草稿，请核对后确认。未识别或未填写的内容保持为空。", ...(recognized < 3 ? ["这份文档可能是空白表或未匹配的格式；没有生成虚构信息。"] : [])] };
}
