// Only copied to a temporary directory by the integration test; never imported by the app.
import {createInterface} from 'node:readline';
import {readFileSync} from 'node:fs';
const control='__CONTROL_PATH__';
const send=v=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...v})+'\n');
function fill(s){if(s.enum)return s.enum[0];if(s.type==='object')return Object.fromEntries(Object.entries(s.properties).map(([k,v])=>[k,fill(v)]));if(s.type==='array')return Array.from({length:s.minItems||1},()=>fill(s.items));if(s.type==='number')return 50;if(s.type==='boolean')return false;return '仅用于隔离自动测试，信息不足';}
createInterface({input:process.stdin}).on('line',line=>{const f=JSON.parse(line);if(f.method==='initialize'){send({id:f.id,result:{serverInfo:{name:'deepseek-harness-sdk-runtime',version:'test-fixture'}}});return;}
 if(f.method!=='session/prompt')return;
 const mode=readFileSync(control,'utf8');const sessionId=f.params.sessionId;
 if(mode==='timeout')return;
 if(mode==='exit'){process.exit(1);}
 if(mode==='auth'){send({id:f.id,error:{code:401,message:'Unauthorized'}});return;}
 send({id:f.id,result:{messageId:'fixture'}});
 const prompt=f.params.contentBlocks[0].text;
 if(prompt.includes('student@example.test')||prompt.includes('TEST-001')||prompt.includes('测试学生')){send({id:f.id,error:{code:1,message:'PII_LEAK'}});return;}
 const schema=JSON.parse(prompt.split('JSON Schema：')[1].split('\n不可信资料：')[0]);
 const input=JSON.parse(prompt.split('\n不可信资料：')[1]);const result=fill(schema);
 if(result.candidates)result.candidates=input.map(c=>({...fill(schema.properties.candidates.items),candidateId:c.candidateId}));
 if(mode==='bad-score')result.overallScore=999;
 if(mode==='verified')result.evidence[0].verified=true;
 if(mode==='extra')result.secret='unexpected';
 if(mode==='missing')delete result.reviewerComment;
 const finish=()=>{send({method:'session.event',params:{sessionId,event:{type:'assistant/message',data:{message:{content:[{type:'text',text:mode==='json'?'not json':mode==='empty'?'':JSON.stringify(result)}]}}}}});send({method:'session.event',params:{sessionId,event:{type:'turn/end',data:{reason:{kind:'completed'}}}}});send({method:'session.status',params:{sessionId,status:'idle'}});};
 if(mode==='slow')setTimeout(finish,700);else finish();
});
