import type { Group, Level, EvidenceItem } from './domain';
export interface ReviewAnalysis {
 overallScore:number; recommendationLevel:Level; reviewerComment:string;
 projectMatch:{etsy:number;amazon:number;aigc:number}; strengths:string[]; risks:string[];
 growthPotential:string; evidenceStrength:string; learningAbility:string; executionPotential:string;
 teamFit:string; timeCommitment:string; aiCapability:string; verificationNeeded:string[];
 recommendedGroup:Group;secondaryGroup:Group;recommendedRole:string;recommendedTasks:string[];
 interviewQuestions:string[];confidence:'高'|'中'|'低';evidence:EvidenceItem[];
}
export interface InsightAnalysis { summary:string; observations:string[]; recommendations:string[]; limitations:string[]; }
export interface ComparisonAnalysis extends InsightAnalysis { candidates:{candidateId:string;strengths:string[];risks:string[];verificationNeeded:string[]}[]; }
export interface AIReport { id:string;kind:'compare'|'insights';candidateIds:string[]; revisions:number[];batch:string;analysis:InsightAnalysis|ComparisonAnalysis;model:string;provider:string;createdAt:string; }
