import "server-only";
import { businessDb } from "@/lib/recruitment/repository";
let initialized=false;
function init(){
 const db=businessDb();if(initialized)return db;
 db.exec("CREATE TABLE IF NOT EXISTS response_versions(scope TEXT PRIMARY KEY,version INTEGER NOT NULL);");
 for(const table of ['recruitment_candidates','recruitment_batches','recruitment_activities']) {
  for(const event of ['INSERT','UPDATE','DELETE']) {
   db.exec(`CREATE TRIGGER IF NOT EXISTS response_${table}_${event.toLowerCase()} AFTER ${event} ON ${table} BEGIN INSERT INTO response_versions(scope,version) VALUES('admin',1) ON CONFLICT(scope) DO UPDATE SET version=version+1; ${table==='recruitment_batches'?"INSERT INTO response_versions(scope,version) VALUES('batches',1) ON CONFLICT(scope) DO UPDATE SET version=version+1;":''} END;`);
  }
 }
 initialized=true;return db;
}
export function adminVersion(){return String(init().prepare("SELECT version FROM response_versions WHERE scope='admin'").get()?.version||0);}
export function studentVersion(userId:string){
 const db=init();return JSON.stringify([db.prepare("SELECT version FROM response_versions WHERE scope='batches'").get()?.version||0,db.prepare("SELECT id,revision FROM recruitment_candidates WHERE ownerId=? ORDER BY id").all(userId)]);
}
