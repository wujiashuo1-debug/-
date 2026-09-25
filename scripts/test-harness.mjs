// Real, non-personal, schema-validated smoke test. Never creates a candidate.
import nextEnv from '@next/env';
import ts from 'typescript';
import {readFile} from 'node:fs/promises';
import {harnessRun} from '../lib/ai/harness-runtime.mjs';
nextEnv.loadEnvConfig(process.cwd());
const code=ts.transpileModule(await readFile('lib/ai/schemas.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {reviewSchema,parseAnalysis}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
try {const result=await harnessRun(`这是一条不含个人信息的系统连通性测试，不是学生档案。没有报名资料，不得编造事实。按信息不足回答，证据标记未核验，分数只用于格式测试。只输出符合此 JSON Schema 的对象：${JSON.stringify(reviewSchema)}`);parseAnalysis(result.text,'review');console.log(JSON.stringify({success:true,provider:result.provider,transport:result.transport,model:result.model,requestId:result.requestId,schemaValidated:true,candidateCreated:false}));}catch(e){console.error(JSON.stringify({success:false,code:e.code||'SCHEMA'}));process.exitCode=1;}
