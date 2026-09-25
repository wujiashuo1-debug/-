import 'server-only';
import {generate} from './provider';
import {promptFor} from './prompts';
import {parseAnalysis} from './schemas';
import {candidateInput} from './privacy';
import {candidate,candidates,businessDb,transaction,saveCandidate,log,adminData} from '@/lib/recruitment/repository';
import {BusinessError} from '@/lib/recruitment/http';
import type {User} from '@/types/auth';
import type {Evaluation} from '@/types/domain';
import type {AIReport,ComparisonAnalysis} from '@/types/ai';
// Bound local execution and prevent duplicate paid requests within this server.
const running=new Set<string>();
async function locked<T>(key:string,run:()=>Promise<T>):Promise<T>{if(running.has(key)||running.size>=2)throw new BusinessError('已有评审正在进行，请稍后再试。',429);running.add(key);try{return await run();}finally{running.delete(key);}}
function invalidResult():never{throw new BusinessError('AI 返回的内容格式不符合评审要求，未保存任何结果。请重试。',502);}
export async function evaluateCandidate(user:User,id:string,revision:unknown,signal?:AbortSignal,includeWorkspace=true){return locked('candidate:'+id,async()=>{
 const c=candidate(id);if(c.isDemo)throw new BusinessError('演示档案不允许评审。');
 if(c.revision!==revision)throw new BusinessError('档案已更新，请刷新后再评审。',409);
 const second=c.status==='待二次评估';
 if(second&&!c.interviews.some(i=>i.status==='已完成'))throw new BusinessError('请先完成面试记录。');
 if(!second&&(c.aiEvaluation||!['已录入','待 AI 评审'].includes(c.status)))throw new BusinessError('当前阶段不能进行初评。');
 const result=await generate(promptFor('review',candidateInput(c,second),second),signal);
 let a;try{a=parseAnalysis(result.text,'review');}catch{invalidResult();}
 const now=new Date().toISOString();const evaluation:Evaluation={id:crypto.randomUUID(),kind:second?'二次评估':'初评',summary:a.reviewerComment,score:a.overallScore,level:a.recommendationLevel,confidence:a.confidence,evidence:a.evidence,recommendedGroup:a.recommendedGroup,secondaryGroup:a.secondaryGroup,role:a.recommendedRole,createdAt:now,provider:result.provider,model:result.model,requestId:result.requestId,analysis:a};
 return transaction(()=>{const current=candidate(id);if(current.revision!==revision)throw new BusinessError('评审期间档案已更新，旧资料的分析未保存，请刷新后重试。',409);
 saveCandidate({...current,aiEvaluation:second?current.aiEvaluation:evaluation,evaluations:[...current.evaluations,evaluation],overallScore:a.overallScore,recommendedLevel:a.recommendationLevel,projectMatch:{ETSY:a.projectMatch.etsy,Amazon:a.projectMatch.amazon,AIGC:a.projectMatch.aigc},growthPotential:a.growthPotential,evidenceStrength:a.evidenceStrength,risks:a.risks,verificationNeeded:a.verificationNeeded,interviewQuestions:a.interviewQuestions,recommendedTasks:a.recommendedTasks,status:second?'待试任务':'AI 初评完成'},current.revision||0);
 log(id,`${current.name} · DeepSeek Harness ${evaluation.kind}完成`,user.name);
 return {...(includeWorkspace?{data:adminData()}:{}),evaluation};});
 });}
function reportsDb(){const db=businessDb();db.exec('CREATE TABLE IF NOT EXISTS recruitment_ai_reports(id TEXT PRIMARY KEY,payload TEXT NOT NULL)');return db;}
export function reports():AIReport[]{return reportsDb().prepare('SELECT payload FROM recruitment_ai_reports ORDER BY rowid DESC LIMIT 100').all().map(r=>JSON.parse(String(r.payload)));}
export async function aggregate(user:User,kind:'compare'|'insights',body:Record<string,unknown>,signal?:AbortSignal){
 const batch=typeof body.batch==='string'?body.batch:'';
 const all=candidates().filter(c=>!c.isDemo&&c.recruitmentBatch===batch);
 const ids=body.ids;
 if(kind==='compare'&&(!Array.isArray(ids)||ids.length<2||ids.length>4||new Set(ids).size!==ids.length||ids.some(id=>typeof id!=='string')))throw new BusinessError('请选择同批次的 2–4 位候选人。');
 const selected=kind==='compare'?all.filter(c=>(ids as string[]).includes(c.id)):all;
 if(kind==='compare'&&selected.length!==(ids as string[]).length)throw new BusinessError('候选人不存在或不属于此批次。');
 if(kind==='insights'&&selected.length<3)throw new BusinessError('暂无足够数据生成招新洞察，至少需要 3 份真实报名。');
 if(selected.length>50)throw new BusinessError('当前版本一次支持最多 50 份资料，请缩小招新批次。');
 return locked(kind+':'+batch,async()=>{
 const result=await generate(promptFor(kind,selected.map(c=>candidateInput(c,true))),signal);let analysis;
 try{analysis=kind==='compare'?parseAnalysis(result.text,'compare'):parseAnalysis(result.text,'insights');
 if('candidates' in analysis){const output=(analysis as ComparisonAnalysis).candidates.map(c=>c.candidateId);if(new Set(output).size!==selected.length||output.length!==selected.length||output.some(id=>!selected.some(c=>c.id===id)))invalidResult();}
 }catch{invalidResult();}
 reportsDb();return transaction(()=>{for(const c of selected)if(candidate(c.id).revision!==c.revision)throw new BusinessError('分析期间资料已更新，请刷新后重新生成。',409);
 const report:AIReport={id:result.requestId,kind,batch,candidateIds:selected.map(c=>c.id),revisions:selected.map(c=>c.revision||0),analysis,provider:result.provider,model:result.model,createdAt:new Date().toISOString()};
 reportsDb().prepare('INSERT INTO recruitment_ai_reports VALUES(?,?)').run(report.id,JSON.stringify(report));log('system',`DeepSeek Harness ${kind==='compare'?'对比':'洞察'}完成`,user.name);return {report};});
 });
}
