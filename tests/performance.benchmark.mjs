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
async function api(path,body,cookie='',requestOrigin=origin){const r=await fetch(origin+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Origin:requestOrigin,Cookie:cookie},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};}
async function register(email,role='student'){const r=await api('/api/auth/register',{name:role==='admin'?'负责人':'原学生',email,password,confirmPassword:password,role,inviteCode:role==='admin'?invite:''});assert.equal(r.status,200);return r.cookie;}

let db;
try{
 for(let i=0;i<100;i++){try{if((await fetch(origin+'/login')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 const admin=await register('bench-admin@example.test','admin'),student=await register('bench-student@example.test');
 await api('/api/admin/workspace',{action:'batch',batch:{name:'性能隔离测试',startsAt:'2026-01-01',endsAt:'2099-12-31'}},admin);
 const batch=(await api('/api/intake',null,admin)).data.batches[0];
 await api('/api/intake',{fields:{name:'原学生',email:'bench-student@example.test',college:'测试学院',major:'测试专业',className:'一班',studentId:'BENCH-1',grade:'新生',groups:'AIGC',weeklyAvailability:'3-6小时',longTermCommitment:'是，我能坚持长期投入',motivation:'参与项目'},batchId:batch.id,submissionKey:randomUUID()},student);
 const c=(await api('/api/admin/workspace',null,admin)).data.data.candidates[0];db=new DatabaseSync(join(dir,'test.sqlite'));
 const insert=db.prepare('INSERT INTO recruitment_candidates(id,ownerId,batch,revision,payload,batchId) VALUES(?,NULL,?,0,?,?)');
 for(let i=0;i<200;i++){const id=randomUUID();insert.run(id,batch.name,JSON.stringify({...c,id,userId:undefined,personId:id,studentId:'BENCH-'+i,parsedText:'Performance fixture. '.repeat(600),managerNotes:'Interview notes. '.repeat(100)}),batch.id);}
 const compact=await fetch(origin+'/api/admin/workspace?compact=1',{headers:{Cookie:admin}});const compactBodyBytes=(await compact.arrayBuffer()).byteLength;
 const results=[];
 for(const [name,path,cookie,concurrency,count] of [['admin','/api/admin/workspace',admin,10,80],['student','/api/student/workspace',student,20,120],['notices','/api/student/notifications',student,20,120]]){
  const warm=await fetch(origin+path,{headers:{Cookie:cookie}});const etag=warm.headers.get('etag');const warmBytes=(await warm.arrayBuffer()).byteLength;const times=[];let bytes=0,cached=0,next=0;
  const begin=performance.now();await Promise.all(Array.from({length:concurrency},async()=>{while(next++<count){const start=performance.now();const r=await fetch(origin+path,{headers:{Cookie:cookie,...(etag?{'If-None-Match':etag}:{})}});if(![200,304].includes(r.status))throw new Error('Benchmark status '+r.status);const size=(await r.arrayBuffer()).byteLength;bytes+=size;if(r.status===304)cached++;times.push(performance.now()-start);}}));
  times.sort((a,b)=>a-b);results.push({name,count,concurrency,fullBodyBytes:warmBytes,transferredBytes:bytes,notModified:cached,wallMs:Math.round(performance.now()-begin),p50Ms:Math.round(times[Math.floor(count*.5)]),p95Ms:Math.round(times[Math.floor(count*.95)])});
 }
 console.log(JSON.stringify({candidates:201,compactBodyBytes,results},null,2));
}finally{db?.close();child.kill('SIGTERM');await new Promise(r=>child.exitCode!==null?r():child.once('exit',r));rmSync(dir,{recursive:true,force:true});}
