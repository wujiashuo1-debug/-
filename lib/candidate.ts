import type { Candidate, CandidateStatus, Group, Level } from "@/types/domain";
export function createCandidate(_index: number, row: [string,string,string,Group,CandidateStatus,Level,string,string]): Candidate {
const [name,college,major,group,,,motivation,experience]=row;
const now=new Date().toISOString();const id=crypto.randomUUID();
return {id,personId:id,name,college,major,motivation,experience,gender:"",className:"",studentId:"",phone:"",wechat:"",email:"",qq:"",hometown:"",grade:"",recruitmentBatch:"",preferredGroups:[group],assignedGroup:null,skills:[],aiTools:[],aiExploration:"",strengths:[],expectations:"",weeklyAvailability:"",longTermCommitment:"",additionalNotes:"",originalFile:null,parsedText:"",aiEvaluation:null,evaluations:[],recommendedLevel:null,overallScore:null,projectMatch:{ETSY:0,Amazon:0,AIGC:0},growthPotential:"尚未评审",evidenceStrength:"尚未评审",risks:[],verificationNeeded:[],interviewQuestions:[],recommendedTasks:[],interviews:[],tasks:[],managerNotes:"",finalDecision:null,status:"待 AI 评审",createdAt:now,updatedAt:now,revision:0,source:"manual_entry"};
}
