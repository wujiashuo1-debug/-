import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
const dir=mkdtempSync(join(tmpdir(),'jia-account-provision-'));
const listener=createServer();await new Promise(r=>listener.listen(0,'127.0.0.1',r));const port=listener.address().port;await new Promise(r=>listener.close(r));
const origin=`http://localhost:${port}`, invite=randomUUID(), password='Original-password-123!';
let child=spawn(process.execPath,[resolve('node_modules/next/dist/bin/next'),'start','--port',String(port)],{env:{...process.env,AUTH_DB_PATH:join(dir,'test.sqlite'),APPLICATION_UPLOAD_DIR:join(dir,'uploads'),APP_ORIGIN:origin,ADMIN_INVITE_CODE:invite},stdio:'ignore'});
let passed=0;const check=(value,label)=>{assert.ok(value,label);passed++;console.log('PASS',label);};
async function api(path,body,cookie='',requestOrigin=origin){const r=await fetch(origin+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Origin:requestOrigin,Cookie:cookie},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};}
async function register(email,role='student'){const r=await api('/api/auth/register',{name:role==='admin'?'负责人':'原学生',email,password,confirmPassword:password,role,inviteCode:role==='admin'?invite:''});assert.equal(r.status,200);return r.cookie;}

try{
 for(let i=0;i<100;i++){try{if((await fetch(origin+'/login')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 const admin=await register('notice-admin@example.test','admin'),student=await register('notice-student@example.test'),other=await register('notice-other@example.test');
 const data=(await api('/api/admin/workspace',{action:'batch',batch:{name:'通知测试',startsAt:'2026-01-01',endsAt:'2099-12-31'}},admin)).data;
 const batchId=data.data.batches[0].id;
 const fields={name:'原学生',email:'notice-student@example.test',college:'测试学院',major:'设计',className:'一班',studentId:'NOTICE-001',grade:'新生',groups:'AIGC',weeklyAvailability:'3-6小时',longTermCommitment:'是，我能坚持长期投入',motivation:'参与实践'};
 const created=await api('/api/intake',{fields,batchId,submissionKey:randomUUID()},student);assert.equal(created.status,200);const id=created.data.id;
 const get=async()=>(await api('/api/admin/workspace',null,admin)).data.data.candidates.find(c=>c.id===id);
 let c=await get();
 const draft={id:randomUUID(),scheduledAt:'2099-01-01T14:00',owner:'负责人',status:'待面试',notes:'私有面试笔记',answers:'私有回答摘要',assessment:'私有评价',score:88,additionalNotes:'私有备注',passed:false};
 assert.equal((await api('/api/admin/workspace',{action:'update',id,revision:c.revision,patch:{interviews:[draft],status:'待面试'}},admin)).status,200);c=await get();
 check((await api('/api/student/notifications',null,student)).data.notifications.length===0,'保存后台草稿不会发布通知');
 check((await api('/api/student/workspace',null,student)).data.applications[0].interviews.length===0,'未发布的面试草稿不出现在学生进度');
 check((await api('/api/student/notifications',null)).status===401,'匿名不能读取通知');
 check((await api('/api/admin/interview-notices?candidateId='+id,null,student)).status===403,'学生不能读取后台发布状态');
 const publish={action:'publish',candidateId:id,revision:c.revision,scheduledAt:'2099-01-01T14:00',location:'教学楼 A302',instructions:'请提前五分钟到场，无需带材料。',owner:'负责人'};
 check((await api('/api/admin/interview-notices',publish,student)).status===403,'学生不能发布面试通知');
 check((await api('/api/admin/interview-notices',publish,admin,'https://other.example')).status===403,'跨站发布通知被拒绝');
 check((await api('/api/admin/interview-notices',{...publish,location:''},admin)).status===400,'发布必须提供地点');
 check((await api('/api/admin/interview-notices',{...publish,scheduledAt:'2001-01-01T14:00'},admin)).status===400,'过去的面试时间不能发布');
 check((await api('/api/admin/interview-notices',{...publish,scheduledAt:'2099-02-30T14:00'},admin)).status===400,'不存在的日历日期不能发布');
 let r=await api('/api/admin/interview-notices',publish,admin);check(r.status===200,'发布通知并同步面试安排');
 let n=(await api('/api/student/notifications',null,student)).data.notifications[0];
 check(n.location===publish.location&&n.scheduledAt===publish.scheduledAt&&!n.readAt,'对应学生收到未读时间地点通知');
 check(!JSON.stringify(n).includes('私有')&&!('score' in n),'通知不含面试笔记评分或内部问题');
 check((await api('/api/student/notifications',null,other)).data.notifications.length===0,'其他学生看不到这条通知');
 check((await api('/api/student/notifications',{id:n.id,version:n.version},other)).status===404,'不能标记他人的通知已读');
 check((await api('/api/admin/interview-notices',publish,admin)).status===409,'重复提交旧发布请求不会产生多条通知');
 c=await get();check(c.interviews[0].notes===draft.notes&&c.interviews[0].score===88,'发布不覆盖内部面试笔记和评分');
 check((await api('/api/admin/workspace',{action:'update',id,revision:c.revision,patch:{interviews:c.interviews.map(i=>({...i,scheduledAt:'2099-01-02T14:00'}))}},admin)).status===400,'已发布时间不能通过草稿静默改动');
 check((await api('/api/admin/workspace',{action:'update',id,revision:c.revision,patch:{interviews:[]}},admin)).status===400,'不能删除已发布通知对应的面试记录');
 await api('/api/student/notifications',{id:n.id,version:n.version},student);
 let read=(await api('/api/admin/interview-notices?candidateId='+id,null,admin)).data.notifications[0];check(!!read.readAt,'管理员可查看学生阅读时间');
 const readAgain=(await api('/api/student/notifications',{id:n.id,version:n.version},student)).data.notifications[0];check(readAgain.readAt===read.readAt,'重复已读操作保持首次阅读时间');
 r=await api('/api/admin/interview-notices',{...publish,revision:c.revision,scheduledAt:'2099-01-02T15:30',location:'教学楼 B201'},admin);check(r.status===200,'改期和更换地点成功发布');
 let updated=(await api('/api/student/notifications',null,student)).data.notifications;check(updated.length===1&&updated[0].version===2&&!updated[0].readAt&&updated[0].location==='教学楼 B201','改期只展示最新安排并重新设为未读');
 check((await api('/api/student/notifications',{id:n.id,version:1},student)).status===409,'旧弹窗不能把新版本误标已读');
 c=await get();r=await api('/api/admin/interview-notices',{action:'cancel',candidateId:id,revision:c.revision,instructions:'面试取消，请等待新安排。'},admin);check(r.status===200,'取消面试会发布取消通知');
 n=(await api('/api/student/notifications',null,student)).data.notifications[0];check(n.state==='cancelled'&&n.version===3&&!n.readAt,'学生收到未读的取消提醒');
 check((await api('/api/student/workspace',null,student)).data.applications[0].interviews.length===0,'取消后不再展示为有效面试安排');
 c=await get();r=await api('/api/admin/interview-notices',{...publish,revision:c.revision},admin);assert.equal(r.status,200);c=await get();
 check((await api('/api/admin/workspace',{action:'update',id,revision:c.revision,patch:{interviews:c.interviews.map(i=>({...i,notes:'面试当天记录',answers:'完整回答',assessment:'完成评价',status:'已完成',passed:true})),status:'待二次评估'}},admin)).status===200,'发布后可继续记录面试并完成');
 c=await get();check((await api('/api/admin/interview-notices',{...publish,revision:c.revision},admin)).status===400,'已完成面试不能再次改期');
 const manual=await api('/api/intake',{fields:{...fields,name:'待开户同学',email:'later@example.test',studentId:'NOTICE-002'},batchId,submissionKey:randomUUID()},admin);assert.equal(manual.status,200);const manualId=manual.data.id;
 const manualC=(await api('/api/admin/workspace',null,admin)).data.data.candidates.find(c=>c.id===manualId);
 r=await api('/api/admin/interview-notices',{...publish,candidateId:manualId,revision:manualC.revision},admin);check(r.status===200&&!r.data.linked,'未关联账号的报名可保存通知并显示待关联');
 const audit=(await api('/api/admin/accounts',null,admin)).data;const item=audit.rows.find(v=>v.id===manualId);
 assert.equal((await api('/api/admin/accounts',{action:'provision',items:[{id:item.id,version:item.version}]},admin)).status,200);
 const login=await api('/api/auth/login',{email:'later@example.test',password:'1234567890'});assert.equal(login.status,200);
 check((await api('/api/student/notifications',null,login.cookie)).data.notifications[0].candidateId===manualId,'补齐账号后可收到原报名已发布的通知');
 // ===== 批量面试通知（一键通知时间与地点）=====
 const revs=async()=>Object.fromEntries((await api('/api/admin/workspace',null,admin)).data.data.candidates.map(v=>[v.id,v.revision]));
 const mk=async(name,sid)=>{const email=`${sid.toLowerCase()}@example.test`;const r=await api('/api/intake',{fields:{...fields,name,email,studentId:sid},batchId,submissionKey:randomUUID()},admin);assert.equal(r.status,200,`创建 ${name}`);return (await api('/api/admin/workspace',null,admin)).data.data.candidates.find(v=>v.id===r.data.id);};
 const targets=async(ids)=>{const r=await revs();return ids.map(id=>({id,revision:r[id]}));};
 const batchUrl='/api/admin/interview-notices/batch';
 const nice={scheduledAt:'2099-03-01T19:00',location:'教学楼 C101 室',owner:'批量负责人',instructions:'请按时到场，无需带材料。'};

 const b1=await mk('批量甲','BATCH-001'),b2=await mk('批量乙','BATCH-002'),b3=await mk('批量丙','BATCH-003');
 check((await api(batchUrl,{action:'publish',...nice,targets:await targets([b1.id,b2.id,b3.id])},student)).status===403,'学生不能批量发布面试通知');
 check((await api(batchUrl,{action:'publish',...nice,targets:await targets([b1.id])},admin,'https://other.example')).status===403,'跨站批量发布被拒绝');
 check((await api(batchUrl,{action:'publish',...nice,targets:[]},admin)).status===400,'批量发布必须先勾选候选人');
 check((await api(batchUrl,{action:'publish',...nice,scheduledAt:'2001-01-01T19:00',targets:await targets([b1.id])},admin)).status===400,'批量发布不接受过去的时间');
 check((await api(batchUrl,{action:'publish',...nice,location:'   ',targets:await targets([b1.id])},admin)).status===400,'批量发布必须有面试地点');
 check((await api(batchUrl,{action:'publish',...nice,targets:[{id:b1.id,revision:1},{id:b1.id,revision:1}]},admin)).status===400,'批量发布不接受重复候选人');
 check((await api(batchUrl,{action:'publish',...nice,targets:await targets([b1.id]),staggerMinutes:999},admin)).status===400,'错峰间隔超出上限被拒绝');

 let br=await api(batchUrl,{action:'publish',...nice,targets:await targets([b1.id,b2.id,b3.id])},admin);
 check(br.status===200&&br.data.summary.published===3&&br.data.summary.failed===0,'一次给三个人发布面试通知');
 check(br.data.results.every(r=>r.scheduledAt===nice.scheduledAt),'未填错峰时三人时间一致');
 check(br.data.results.every(r=>r.message.includes('尚未关联')),'未关联学生账号的人会提示待关联');
 const sn=(await api('/api/student/notifications',null,student)).data.notifications;
 check(sn.length===1&&sn.every(n=>n.candidateId===id),'批量发布只发给被勾选的人，不影响其他学生');
 const afterBatch=(await api('/api/admin/workspace',null,admin)).data.data.candidates;
 check(afterBatch.filter(c=>[b1.id,b2.id,b3.id].includes(c.id)).every(c=>c.interviews.at(-1).location===nice.location&&c.interviews.at(-1).noticeState==='published'),'批量发布把面试地点写进候选人档案');

 br=await api(batchUrl,{action:'publish',...nice,targets:await targets([b1.id,b2.id])},admin);
 check(br.status===200&&br.data.summary.skipped===2&&br.data.summary.published===0,'安排没变化时批量跳过，不重复推送');

 br=await api(batchUrl,{action:'publish',...nice,scheduledAt:'2099-03-02T19:00',location:'教学楼 C202 室',targets:await targets([b1.id])},admin);
 check(br.status===200&&br.data.summary.published===1,'批量改期会发布更新通知');

 const b4=await mk('批量丁','BATCH-004'),b5=await mk('批量戊','BATCH-005');
 br=await api(batchUrl,{action:'publish',...nice,scheduledAt:'2099-04-01T19:00',location:'教学楼 D301 室',targets:await targets([b4.id,b5.id]),staggerMinutes:20},admin);
 check(br.status===200&&br.data.results[0].scheduledAt==='2099-04-01T19:00'&&br.data.results[1].scheduledAt==='2099-04-01T19:20','错峰间隔按勾选顺序依次推迟');
 check((await api(batchUrl,{action:'publish',...nice,scheduledAt:'2099-04-02T19:00',location:'教学楼 D302 室',targets:await targets([b4.id]),staggerMinutes:999},admin)).status===400,'错峰上限校验在写入前完成');

 const stale=(await revs())[b1.id];
 br=await api(batchUrl,{action:'publish',...nice,scheduledAt:'2099-05-01T19:00',location:'教学楼 E401 室',targets:[{id:b1.id,revision:stale-1},...await targets([b2.id])]},admin);
 check(br.status===200&&br.data.summary.failed===1&&br.data.summary.published===1,'一个人提交过期只失败他自己，其他人照常发布');
 check(br.data.results.find(r=>r.id===b1.id).message.includes('刷新'),'过期提交给出刷新提示');
 check((await revs())[b1.id]===stale,'失败的人没有被改动');

 br=await api(batchUrl,{action:'publish',...nice,scheduledAt:'2099-06-01T19:00',location:'教学楼 F1 室',targets:await targets([id])},admin);
 check(br.status===200&&br.data.summary.failed===1&&br.data.results[0].message.includes('已完成'),'已完成的面试不会被批量改期');

 const b6=await mk('批量己','BATCH-006');
 br=await api(batchUrl,{action:'publish',...nice,scheduledAt:'2099-07-01T19:00',location:'教学楼 G1 室',targets:await targets([b6.id])},admin);
 check(br.status===200&&br.data.summary.published===1,'为批量取消准备一条已发布通知');
 br=await api(batchUrl,{action:'cancel',instructions:'面试取消，等候新安排。',targets:await targets([b6.id])},admin);
 check(br.status===200&&br.data.summary.published===1,'批量取消会发布取消通知');
 const b6c=(await api('/api/admin/workspace',null,admin)).data.data.candidates.find(c=>c.id===b6.id);
 check(b6c.interviews.at(-1).noticeState==='cancelled','批量取消后档案标记为已取消');
 br=await api(batchUrl,{action:'cancel',instructions:'再取消一次。',targets:await targets([b6.id])},admin);
 check(br.status===200&&br.data.summary.failed===1,'重复批量取消同一个人会失败而不是重复推送');

 br=await api(batchUrl,{action:'publish',...nice,scheduledAt:'2099-08-01T19:00',location:'教学楼 H1 室',targets:await targets([manualId])},admin);
 check(br.status===200&&br.data.summary.published===1,'批量发布可以给已关联账号的报名改期');
 const batchNotice=(await api('/api/student/notifications',null,login.cookie)).data.notifications[0];
 check(batchNotice.scheduledAt==='2099-08-01T19:00'&&batchNotice.location==='教学楼 H1 室'&&batchNotice.version===2&&!batchNotice.readAt,'批量改期后学生端看到最新时间地点并重新标为未读');

 // ===== 静默撤回：删掉通知，但不给学生发任何消息 =====
 check((await api(batchUrl,{action:'withdraw',targets:await targets([manualId])},student)).status===403,'学生不能静默撤回面试通知');
 check((await api(batchUrl,{action:'withdraw',targets:await targets([manualId])},admin,'https://other.example')).status===403,'跨站静默撤回被拒绝');
 check((await api(batchUrl,{action:'withdraw',targets:[]},admin)).status===400,'静默撤回必须先勾选候选人');
 check((await api('/api/admin/interview-notices?candidateId='+manualId,null,admin)).data.notifications.length===1,'撤回前该候选人确实有一条已发布通知');
 br=await api(batchUrl,{action:'withdraw',targets:await targets([manualId])},admin);
 check(br.status===200&&br.data.summary.published===1&&br.data.summary.failed===0,'静默撤回成功');
 check((await api('/api/admin/interview-notices?candidateId='+manualId,null,admin)).data.notifications.length===0,'撤回后后台已看不到这条通知');
 check((await api('/api/student/notifications',null,login.cookie)).data.notifications.length===0,'学生端看不到原通知，也没有收到任何消息（与「取消」不同）');
 check((await api('/api/student/workspace',null,login.cookie)).data.applications[0].interviews.length===0,'撤回后学生进度里不再展示面试安排');
 br=await api(batchUrl,{action:'withdraw',targets:await targets([manualId])},admin);
 check(br.status===200&&br.data.summary.failed===1,'没有通知可撤的人记为失败，不影响整批');

 const republish={action:'publish',candidateId:manualId,revision:(await revs())[manualId],scheduledAt:'2099-09-09T19:00',location:'教学楼 Z1 室',owner:'负责人',instructions:'重新安排。'};
 check((await api('/api/admin/interview-notices',republish,admin)).status===200,'撤回后可以重新发布');
 const fresh=(await api('/api/student/notifications',null,login.cookie)).data.notifications[0];
 check(fresh.version===1&&fresh.title==='面试邀请'&&!fresh.readAt,'撤回后重发是一条全新的「面试邀请」，而不是「安排更新」');

 const final=(await api('/api/student/notifications',null,student)).data.notifications[0];await api('/api/student/notifications',{id:final.id,version:final.version},student);
 child.kill('SIGTERM');await new Promise(r=>child.once('exit',r));
 child=spawn(process.execPath,[resolve('node_modules/next/dist/bin/next'),'start','--port',String(port)],{env:{...process.env,AUTH_DB_PATH:join(dir,'test.sqlite'),APPLICATION_UPLOAD_DIR:join(dir,'uploads'),APP_ORIGIN:origin,ADMIN_INVITE_CODE:invite},stdio:'ignore'});
 for(let i=0;i<100;i++){try{if((await fetch(origin+'/login')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 const persisted=(await api('/api/student/notifications',null,student)).data.notifications[0];check(persisted.id===final.id&&!!persisted.readAt,'服务器重启后通知与已读状态保留');
 console.log(`面试通知集成测试通过：${passed} 项。`);
}finally{child.kill('SIGTERM');await new Promise(r=>child.exitCode!==null?r():child.once('exit',r));rmSync(dir,{recursive:true,force:true});}
