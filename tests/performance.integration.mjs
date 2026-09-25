import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
const dir=mkdtempSync(join(tmpdir(),'jia-account-provision-'));
const listener=createServer();await new Promise(r=>listener.listen(0,'127.0.0.1',r));const port=listener.address().port;await new Promise(r=>listener.close(r));
const origin=`http://localhost:${port}`, invite=randomUUID(), password='Original-password-123!';
const child=spawn(process.execPath,[resolve('node_modules/next/dist/bin/next'),'start','--port',String(port)],{env:{...process.env,AUTH_DB_PATH:join(dir,'test.sqlite'),APPLICATION_UPLOAD_DIR:join(dir,'uploads'),APP_ORIGIN:origin,ADMIN_INVITE_CODE:invite},stdio:'ignore'});
let passed=0;const check=(value,label)=>{assert.ok(value,label);passed++;console.log('PASS',label);};
async function api(path,body,cookie='',requestOrigin=origin){const r=await fetch(origin+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Origin:requestOrigin,Cookie:cookie},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};}
async function register(email,role='student'){const r=await api('/api/auth/register',{name:role==='admin'?'负责人':'原学生',email,password,confirmPassword:password,role,inviteCode:role==='admin'?invite:''});assert.equal(r.status,200);return r.cookie;}

let db;
try{
 for(let i=0;i<100;i++){try{if((await fetch(origin+'/login')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 const admin=await register('cache-admin@example.test','admin'),student=await register('cache-student@example.test'),other=await register('cache-other@example.test');
 await api('/api/admin/workspace',{action:'batch',batch:{name:'缓存一致性',startsAt:'2026-01-01',endsAt:'2099-12-31'}},admin);
 const batch=(await api('/api/intake',null,admin)).data.batches[0];
 const application=await api('/api/intake',{fields:{name:'原学生',email:'cache-student@example.test',college:'测试学院',major:'设计',className:'一班',studentId:'CACHE-001',grade:'新生',groups:'AIGC',weeklyAvailability:'3-6小时',longTermCommitment:'是，我能坚持长期投入',motivation:'参与真实项目'},batchId:batch.id,submissionKey:randomUUID()},student);assert.equal(application.status,200);const id=application.data.id;
 async function get(path,cookie,tag){return fetch(origin+path,{headers:{Cookie:cookie,...(tag?{'If-None-Match':tag}:{})}});}
 let r=await get('/api/admin/workspace?compact=1',admin);const tag=r.headers.get('etag');const initial=await r.json();check(!!tag&&r.headers.get('cache-control').includes('private')&&r.headers.get('vary').includes('Cookie'),'私有响应按会话区分且强制校验版本');
 check((await get('/api/admin/workspace?compact=1',admin,tag)).status===304,'未变的后台数据返回304');
 check((await get('/api/admin/workspace?compact=1','',tag)).status===401,'命中版本也不能绕过登录');
 check((await get('/api/admin/workspace?compact=1',student,tag)).status===403,'命中版本也不能绕过管理员权限');
 check(initial.data.candidates[0].applicationData===undefined&&initial.data.candidates[0].parsedText==='','列表去除重复原文');
 const full=(await api('/api/admin/workspace',null,admin)).data.data.candidates[0];check(!!full.applicationData,'完整接口仍保留全部报名资料');
 check((await api('/api/intake/applications/'+id,null,student)).data.fields.motivation==='参与真实项目','学生仍可查看原始报名字段');
 const st=(await get('/api/student/workspace',student)).headers.get('etag');
 r=await get('/api/student/workspace',other,st);check(r.status===200&&(await r.json()).applications.length===0,'不同账号不能复用另一学生的缓存');
 await api('/api/admin/workspace',{action:'update',id,revision:full.revision,patch:{managerNotes:'新的私有备注'}},admin);
 r=await get('/api/admin/workspace?compact=1',admin,tag);check(r.status===200&&(await r.json()).data.candidates[0].managerNotes==='新的私有备注','管理员修改立即使旧响应失效');
 check((await get('/api/student/workspace',student,st)).status===200,'报名版本变化立即使学生响应失效');
 let c=(await api('/api/admin/workspace',null,admin)).data.data.candidates[0];const nt=(await get('/api/student/notifications',student)).headers.get('etag');
 check((await get('/api/student/notifications',student,nt)).status===304,'未变通知轻量返回304');
 await api('/api/admin/interview-notices',{action:'publish',candidateId:id,revision:c.revision,scheduledAt:'2099-01-01T14:00',location:'A201',owner:'负责人',instructions:'按时到场'},admin);
 r=await get('/api/student/notifications',student,nt);check(r.status===200,'新面试通知使旧缓存立即失效');let n=(await r.json()).notifications[0];const nt2=r.headers.get('etag');
 await api('/api/student/notifications',{id:n.id,version:n.version},student);r=await get('/api/student/notifications',student,nt2);check(r.status===200&&!!(await r.json()).notifications[0].readAt,'已读操作立即使缓存失效');
 const beforeBatch=(await get('/api/student/workspace',student)).headers.get('etag');await api('/api/admin/workspace',{action:'batch',batch:{name:'新增批次',startsAt:'2026-01-01',endsAt:'2099-12-31'}},admin);check((await get('/api/student/workspace',student,beforeBatch)).status===200,'批次更新立即反映到学生缓存');
 const externalTag=(await get('/api/admin/workspace?compact=1',admin)).headers.get('etag');db=new DatabaseSync(join(dir,'test.sqlite'));db.prepare("UPDATE recruitment_candidates SET payload=json_set(payload,'$.managerNotes','外部更新'),revision=revision+1 WHERE id=?").run(id);
 r=await get('/api/admin/workspace?compact=1',admin,externalTag);check(r.status===200&&(await r.json()).data.candidates[0].managerNotes==='外部更新','独立数据库连接修改也会失效，无进程内陈旧缓存');
 check(db.prepare('PRAGMA journal_mode').get().journal_mode==='wal','启用WAL并发读写');
 await api('/api/auth/logout',{},student);check((await get('/api/student/workspace',student,st)).status===401,'退出后已有缓存版本不能继续读取');
 console.log(`性能一致性测试通过：${passed} 项。`);
}finally{db?.close();child.kill('SIGTERM');await new Promise(r=>child.exitCode!==null?r():child.once('exit',r));rmSync(dir,{recursive:true,force:true});}
