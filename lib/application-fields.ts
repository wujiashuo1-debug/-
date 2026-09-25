export const applicationSections = [
  { title: "01 基本信息", fields: [
    ["name", "姓名"], ["gender", "性别"], ["college", "学院"], ["major", "专业"],
    ["className", "班级"], ["studentId", "学号"], ["phone", "手机"], ["wechat", "微信号"],
    ["email", "邮箱（常用）"], ["qq", "QQ（常用）"], ["hometown", "家乡"], ["grade", "年级"],
  ] },
  { title: "02 加入动机与兴趣方向", fields: [["motivationReasons", "加入动机（可多选）"], ["motivation", "加入动机补充"], ["groups", "兴趣项目组（可多选）"]] },
  { title: "03 能力与经验", fields: [["skills", "能力标签（可多选）"], ["commerceExperience", "跨境电商相关经验"], ["contentExperience", "短视频／内容创作经验"], ["designExperience", "AI／设计相关经验"], ["otherExperience", "其他项目／实习／工作经验"]] },
  { title: "04 AI 工具使用与探索", fields: [["textTools", "文本类 AI 工具"], ["imageTools", "图像类 AI 工具"], ["videoTools", "视频类 AI 工具"], ["otherTools", "其他工具"], ["aiExploration", "AI 探索方向／想实现的想法"]] },
  { title: "05 个人特质与时间投入", fields: [["strengths", "个人优点"], ["expectations", "希望从社团获得什么"], ["weeklyAvailability", "每周可投入时间"], ["longTermCommitment", "是否可以长期参与"]] },
  { title: "06 其他补充", fields: [["additionalNotes", "想法／作品／计划／其他内容"], ["workLinks", "作品链接（每行一个）"]] },
] as const;
export const applicationChoices: Record<string, string[]> = {
  gender: ["男", "女", "其他"], grade: ["新生", "老生"],
  groups: ["Amazon", "ETSY", "AIGC"],
  motivationReasons: ["想学习跨境电商／互联网商业实战", "想参与真实项目，提升实战能力", "对赚钱／创业感兴趣", "想认识优秀的伙伴，拓展人脉", "对视频创作／AI 内容创作感兴趣", "其他"],
  skills: ["视频拍摄", "剪辑制作", "文案写作", "设计／美工", "英语能力", "数据分析", "沟通表达", "项目管理", "运营经验", "市场／销售", "编程技术", "其他"],
  textTools: ["ChatGPT", "Claude", "豆包", "通义千问", "Kimi", "其他"],
  imageTools: ["Midjourney", "即梦", "Nanobanana", "其他"],
  videoTools: ["Runway", "Seedance", "可灵", "其他"],
  weeklyAvailability: ["3小时以内", "3-6小时", "6-10小时", "10小时以上"],
  longTermCommitment: ["是，我能坚持长期投入", "视情况而定", "不确定"],
};
export const multipleChoiceFields = new Set(["motivationReasons", "groups", "skills", "textTools", "imageTools", "videoTools"]);
export const requiredApplicationFields = new Set(["name", "college", "major", "className", "studentId", "grade", "groups", "weeklyAvailability", "longTermCommitment"]);
export const applicationLabels: Record<string, string> = Object.fromEntries(applicationSections.flatMap(section => [...section.fields] as readonly (readonly [string, string])[]));
export const sourceLabels: Record<string, string> = {
  student_web_form: "学生在线填写", student_docx_upload: "学生上传文档",
  admin_docx_upload: "管理员上传文档", admin_manual: "管理员手动录入",
  student_form: "学生在线填写", manual_entry: "管理员手动录入",
};
export type ApplicationFields = Record<string, string>;
export interface ApplicationAttachment { id: string; name: string; size: number; mediaType: string; createdAt: string; }
