import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
const root=mkdtempSync(join(tmpdir(),'jia-migration-')),path=join(root,'data.sqlite');
try{
 const db=new DatabaseSync(path);db.exec('CREATE TABLE users(id TEXT); INSERT INTO users VALUES (\'kept\'); CREATE TABLE recruitment_candidates(id TEXT,ownerId TEXT,batch TEXT,revision INTEGER,payload TEXT); CREATE TABLE recruitment_activities(id TEXT,candidateId TEXT,payload TEXT); CREATE TABLE recruitment_batches(id TEXT,name TEXT,payload TEXT)');
 for(const [id,isDemo,ownerId] of [['demo',true,null],['real',false,'kept']])db.prepare('INSERT INTO recruitment_candidates VALUES(?,?,?,0,?)').run(id,ownerId,'正式批次',JSON.stringify({id,isDemo,revision:0,tasks:[],evaluations:[],motivation:'真实内容保持'}));
 db.prepare('INSERT INTO recruitment_activities VALUES(?,?,?)').run('activity','demo','{}');
 db.prepare('INSERT INTO recruitment_batches VALUES(?,?,?)').run('b26','2026 秋季招新','{}');
 db.close();
 const r=spawnSync(process.execPath,['scripts/clean-legacy-data.mjs'],{env:{...process.env,AUTH_DB_PATH:path,MIGRATION_BACKUP_DIR:join(root,"backups")},encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);
 const after=new DatabaseSync(path,{readOnly:true});assert.equal(after.prepare('SELECT COUNT(*) n FROM users').get().n,1);const rows=after.prepare('SELECT payload FROM recruitment_candidates').all();assert.equal(rows.length,1);assert.equal(JSON.parse(rows[0].payload).motivation,'真实内容保持');assert.equal(after.prepare('SELECT COUNT(*) n FROM recruitment_activities').get().n,0);assert.equal(after.prepare('SELECT COUNT(*) n FROM recruitment_batches').get().n,0);after.close();
 console.log('PASS 清理迁移保留账号和真实报名，仅删除演示档案、关联活动与空演示批次');
}finally{rmSync(root,{recursive:true,force:true});}
