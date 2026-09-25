// Node-only Harness wire adapter. Prompts travel over stdin, never shell argv.
import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,readFile,writeFile,rm,unlink,symlink} from 'node:fs/promises';
import {resolve,join,isAbsolute} from 'node:path';
import {homedir} from 'node:os';
import {randomUUID} from 'node:crypto';
export class HarnessError extends Error { constructor(code) {super(code);this.code=code;} }
function failureCode(error) {
 const text=JSON.stringify(error||{}).toLowerCase();
 if(/401|403|unauthorized|api.key|authentication|credential/.test(text))return 'AUTH';
 if(/402|429|quota|balance|rate.limit|insufficient/.test(text))return 'QUOTA';
 if(/model.*not.*found|model_not_found|unknown.model/.test(text))return 'MODEL_NOT_FOUND';
 if(/timeout|timed.out/.test(text))return 'TIMEOUT';
 if(/network|fetch.failed|econn|enotfound/.test(text))return 'NETWORK';
 return 'MODEL_ERROR';
}
export async function harnessRun(prompt, options={}) {
 const cli=process.env.DEEPSEEK_HARNESS_CLI_PATH, model=process.env.DEEPSEEK_HARNESS_MODEL;
 if(!cli||!isAbsolute(cli)||!model)throw new HarnessError('NOT_CONFIGURED');
 const root=resolve('.local/harness');await mkdir(root,{recursive:true,mode:0o700});
 const home=await mkdtemp(join(root,'request-'));const profile=join(home,'profiles/recruitment');await mkdir(profile,{recursive:true,mode:0o700});
 await writeFile(join(profile,'package.json'),JSON.stringify({name:'jia-recruitment-harness',private:true,dsh:{profile:{bundles:['@deepseek-ai/dsh-sdk-minimal'],patchReload:'startup'}}}));
 await writeFile(join(profile,'cordis.patch.yml'),await readFile(resolve('config/harness/recruitment.patch.yml')));
 // The bundle and its plugins resolve from the dsh installation, then the
 // profile directory. The harness runtime is a self-contained install in
 // harness/, so link that tree into the profile as the second anchor.
 const modules=join(profile,'node_modules');
 const unlinkModules=async()=>{await unlink(modules).catch(()=>{});};
 try {await symlink(resolve('harness/node_modules'),modules,process.platform==='win32'?'junction':'dir');}
 catch {await rm(home,{recursive:true,force:true});throw new HarnessError('START_FAILED');}
 const id=randomUUID();let child;
 try {
 return await new Promise((resolveResult,reject)=>{
 let buffer='',output='',done=false,ended=false,bytes=0;
 const finish=(error)=>{if(done)return;done=true;clearTimeout(timer);options.signal?.removeEventListener('abort',abort);child.stdin.end();child.kill('SIGTERM');const kill=setTimeout(()=>child.kill('SIGKILL'),2000);kill.unref();if(error)reject(error);else resolveResult({text:output,model,requestId:id,provider:'deepseek-harness',transport:'sdk-jsonrpc'});};
 const abort=()=>finish(new HarnessError('CANCELLED'));
 // Deliberate allowlist: do not pass website auth secrets to the runtime.
 const env={PATH:process.env.PATH,HOME:homedir(),DSH_HOME:home,DEEPSEEK_HARNESS_CREDENTIALS_PATH:process.env.DEEPSEEK_HARNESS_CREDENTIALS_PATH||join(homedir(),'.dsh/.credentials.yaml')};
 if(process.env.DEEPSEEK_HARNESS_API_KEY)env.DEEPSEEK_API_KEY=process.env.DEEPSEEK_HARNESS_API_KEY;
 if(process.env.DEEPSEEK_HARNESS_BASE_URL)env.DEEPSEEK_BASE_URL=process.env.DEEPSEEK_HARNESS_BASE_URL;
 child=spawn(process.execPath,[cli,'--profile','recruitment'],{cwd:home,env,stdio:['pipe','pipe','pipe']});
 const timer=setTimeout(()=>finish(new HarnessError('TIMEOUT')),Math.min(300000,Math.max(1000,Number(process.env.DEEPSEEK_HARNESS_TIMEOUT_MS)||180000)));
 child.on('error',()=>finish(new HarnessError('START_FAILED')));child.stdin.on('error',()=>finish(new HarnessError('CONNECTION')));
 // Consume and discard stderr: it may include reasoning or sensitive upstream errors.
 child.stderr.on('data',()=>{});
 child.on('exit',()=>{if(!done)finish(new HarnessError('EXITED'));});
 const send=(rid,method,params)=>child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:rid,method,params})+'\n');
 child.stdout.on('data',chunk=>{
 bytes+=chunk.length;if(bytes>8_000_000)return finish(new HarnessError('OUTPUT_TOO_LARGE'));
 buffer+=chunk.toString();let end;
 while((end=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,end);buffer=buffer.slice(end+1);let frame;try{frame=JSON.parse(line);}catch{return finish(new HarnessError('PROTOCOL'));}
 if(frame.error){return finish(new HarnessError(failureCode(frame.error)));}
 if(frame.id===1){if(frame.result?.serverInfo?.name!=='deepseek-harness-sdk-runtime')return finish(new HarnessError('PROTOCOL'));send(2,'session/prompt',{sessionId:id,contentBlocks:[{type:'text',text:prompt}]});}
 if(frame.params?.sessionId!==id)continue;
 const event=frame.params.event;
 if(frame.method==='session.event'&&event){
 if(event.type==='tool/call')return finish(new HarnessError('TOOL_BLOCKED'));
 if(event.type==='assistant/message'){const content=event.data?.message?.content; if(Array.isArray(content))output=content.filter(b=>b.type==='text').map(b=>b.text).join('');}
 if(event.type==='turn/end'){if(event.data?.reason?.kind!=='completed')return finish(new HarnessError(failureCode(event.data?.reason?.error)));ended=true;}
 }
 if(frame.method==='session.status'&&frame.params.status==='idle'&&ended){if(!output.trim())return finish(new HarnessError('EMPTY'));finish();}
 }
 });
 options.signal?.addEventListener('abort',abort,{once:true});if(options.signal?.aborted)return abort();
 send(1,'initialize',{cwd:home,provider:'deepseek-official',model,maxTokens:12000,reasoningEffort:'off'});
 });
 } finally {if(child&&child.exitCode===null)await new Promise(r=>{child.once('exit',r);setTimeout(r,2500).unref();});await unlinkModules();await rm(home,{recursive:true,force:true});}
}
