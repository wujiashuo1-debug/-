import type { ReviewAnalysis, InsightAnalysis, ComparisonAnalysis } from '@/types/ai';
type Schema={type:'object'|'array'|'string'|'number'|'boolean';properties?:Record<string,Schema>;items?:Schema;enum?:unknown[];minLength?:number;maxLength?:number;minimum?:number;maximum?:number;minItems?:number;maxItems?:number;required?:string[];additionalProperties?:false};
const str:Schema={type:'string',minLength:1,maxLength:3000};const list:Schema={type:'array',items:str,maxItems:15};const score:Schema={type:'number',minimum:0,maximum:100};
const enumeration=(...values:string[]):Schema=>({type:'string',enum:values});
const object=(properties:Record<string,Schema>):Schema=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
export const reviewSchema=object({overallScore:score,recommendationLevel:enumeration('A','B','C','D'),reviewerComment:str,projectMatch:object({etsy:score,amazon:score,aigc:score}),strengths:list,risks:list,growthPotential:str,evidenceStrength:str,learningAbility:str,executionPotential:str,teamFit:str,timeCommitment:str,aiCapability:str,verificationNeeded:list,recommendedGroup:enumeration('ETSY','Amazon','AIGC'),secondaryGroup:enumeration('ETSY','Amazon','AIGC'),recommendedRole:str,recommendedTasks:list,interviewQuestions:list,confidence:enumeration('高','中','低'),evidence:{type:'array',minItems:1,maxItems:20,items:object({kind:enumeration('填报信息','自我描述','AI 推断'),text:str,source:str,verified:{type:'boolean',enum:[false]}})}});
export const insightSchema=object({summary:str,observations:list,recommendations:list,limitations:list});
export const comparisonSchema=object({...insightSchema.properties,candidates:{type:'array',minItems:2,maxItems:4,items:object({candidateId:str,strengths:list,risks:list,verificationNeeded:list})}});
export function validate(value:unknown,schema:Schema):boolean {
 if(schema.enum&&!schema.enum.includes(value))return false;
 if(schema.type==='string')return typeof value==='string'&&value.trim().length>=(schema.minLength||0)&&value.length<=(schema.maxLength||10000);
 if(schema.type==='number')return typeof value==='number'&&Number.isFinite(value)&&value>=(schema.minimum??-Infinity)&&value<=(schema.maximum??Infinity);
 if(schema.type==='boolean')return typeof value==='boolean';
 if(schema.type==='array')return Array.isArray(value)&&value.length>=(schema.minItems||0)&&value.length<=(schema.maxItems||100)&&value.every(v=>validate(v,schema.items!));
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const v=value as Record<string,unknown>, props=schema.properties!;
 return Object.keys(v).every(k=>k in props)&&Object.keys(props).every(k=>Object.hasOwn(v,k)&&validate(v[k],props[k]));
}
export function parseAnalysis(text:string,kind:'review'):ReviewAnalysis;
export function parseAnalysis(text:string,kind:'insights'):InsightAnalysis;
export function parseAnalysis(text:string,kind:'compare'):ComparisonAnalysis;
export function parseAnalysis(text:string,kind:'review'|'insights'|'compare') {
 if(text.length>150000)throw new Error('SCHEMA');
 const plain=text.trim().replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,'');
 const value:unknown=JSON.parse(plain);
 if(!validate(value,kind==='review'?reviewSchema:kind==='compare'?comparisonSchema:insightSchema))throw new Error('SCHEMA');
 return value;
}
