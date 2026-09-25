import type { Candidate } from '@/types/domain';
export function redact(text:string,c:Candidate) {
 let value=text;
 for(const secret of [c.name,c.phone,c.wechat,c.qq,c.email,c.studentId].filter(v=>v&&v!=='未提供'&&v.length>=2))value=value.split(secret).join('[已隐去]');
 return value.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[邮箱已隐去]').replace(/(?:\+?86[-\s]?)?1[3-9]\d{9}/g,'[手机已隐去]').replace(/(?:微信|QQ|学号|电话|手机)\s*[:：]?\s*[a-zA-Z0-9_+\-]{5,}/gi,'[联系方式已隐去]');
}
export function candidateInput(c:Candidate,second=false) {
 const data={candidateId:c.id,college:c.college,major:c.major,grade:c.grade,preferredGroups:c.preferredGroups,skills:c.skills,experience:c.experience,aiTools:c.aiTools,aiExploration:c.aiExploration,motivation:c.motivation,expectations:c.expectations,weeklyAvailability:c.weeklyAvailability,longTermCommitment:c.longTermCommitment,additionalNotes:c.additionalNotes,selfReportedStrengths:c.strengths,
 confirmedExperience: c.applicationData ? Object.fromEntries(["commerceExperience","contentExperience","designExperience","otherExperience","textTools","imageTools","videoTools","otherTools"].map(key => [key,c.applicationData?.[key] || ""])) : undefined,
 interviews:second?c.interviews.filter(i=>i.status==='已完成').map(i=>({answers:i.answers,assessment:i.assessment,additionalNotes:i.additionalNotes})):[]};
 function clean(value:unknown):unknown {if(typeof value==='string')return redact(value,c);if(Array.isArray(value))return value.map(clean);if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,k==='candidateId'?v:clean(v)]));return value;}
 return clean(data);
}
