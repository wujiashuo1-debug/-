'use client';
import {useEffect,useState} from 'react';
import type {Candidate} from '@/types/domain';
import type {AIReport,ComparisonAnalysis} from '@/types/ai';
export function AIPanel({kind,candidates,batch}:{kind:'compare'|'insights';candidates:Candidate[];batch:string}){
 const [report,setReport]=useState<AIReport|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const ids=candidates.map(c=>c.id).sort().join(',');
 useEffect(()=>{let active=true;fetch('/api/admin/ai/reports').then(r=>r.json()).then(v=>{if(active)setReport((v.reports as AIReport[]||[]).find(r=>r.kind===kind&&r.batch===batch&&[...r.candidateIds].sort().join(',')===ids)||null);}).catch(()=>{if(active)setError('读取历史分析失败，请刷新重试。');});return()=>{active=false;};},[kind,batch,ids]);
 const sufficient=candidates.length>=(kind==='compare'?2:3);
 const stale=report&&report.candidateIds.some((id,i)=>candidates.find(c=>c.id===id)?.revision!==report.revisions[i]);
 async function run(){setBusy(true);setError('');try{const r=await fetch('/api/admin/ai/'+kind,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({batch,ids:candidates.map(c=>c.id)})});const value=await r.json();if(!r.ok)throw new Error(value.error);setReport(value.report);}catch(e){setError(e instanceof Error?e.message:'AI 调用失败，请重试。');}finally{setBusy(false);}}
 return <section className="insight"><div className="insight-symbol" aria-hidden>✧</div><div className="stack"><div className="inline"><h2>{kind==='compare'?'AI 综合对比意见':'AI 招新洞察'}</h2><span className="badge purple">DeepSeek Harness</span></div>
 {!sufficient?<p>暂无足够数据生成{kind==='compare'?'对比分析':'招新洞察'}。</p>:<button className="btn" disabled={busy} onClick={run}>{busy?'正在分析，请稍候…':report?'重新生成分析':'生成 AI 分析'}</button>}
 {error&&<p className="notice" role="alert">{error}</p>}
 {report&&<><p className="muted">{report.model} · {new Date(report.createdAt).toLocaleString('zh-CN')}{stale?' · 资料已更新，以下为历史分析':''}</p><p>{report.analysis.summary}</p>{(['observations','recommendations','limitations'] as const).map((k,i)=><div key={k}><h3>{['观察','建议','局限'][i]}</h3><ul>{report.analysis[k].map((s,j)=><li key={j}>{s}</li>)}</ul></div>)}{'candidates' in report.analysis&&(report.analysis as ComparisonAnalysis).candidates.map(c=><div key={c.candidateId}><h3>{candidates.find(v=>v.id===c.candidateId)?.name||'候选人'}</h3><p>优势：{c.strengths.join('；')}</p><p>风险：{c.risks.join('；')}</p><p>待验证：{c.verificationNeeded.join('；')}</p></div>)}<small>请求编号：{report.id}</small></>}
 </div></section>;
}
