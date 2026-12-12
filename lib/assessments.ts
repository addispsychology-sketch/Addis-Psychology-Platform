export type AssessmentChoice={value:number;score:number;label:string};
export type AssessmentQuestion={id:string;text:string;choices:AssessmentChoice[];required:boolean;scored:boolean;format:'frequency'|'cards'|'yesno'|'severity'};
export type AssessmentProfile={id:string;label:string;score:number;max:number};
export type AssessmentBand={min:number;max:number;label:string;summary:string;next:string;profiles?:AssessmentProfile[]};
export type AssessmentDefinition={instructions:string;layout:'grouped'|'step';questions:AssessmentQuestion[];bands:AssessmentBand[];maxScore:number;requiresSafetyProtocol:boolean;resultMode?:'sum'|'profile';subscales?:{id:string;label:string;items:string[];method:'sum'|'mean'}[]};
export type AssessmentMetadata={name:string;category:string;developer:string;description:string;minutes:number;population:string;language:string;minimumAge:number;ethiopianEvidence:string;languageLimitation:string;license:string;sourceUrl:string;licenseUrl:string;references:{title:string;url:string;note:string}[];scoringNote:string};
export type AssessmentInstrument={id:string;slug:string;version:number;status:'draft'|'approved'|'retired';public_enabled:boolean;assigned_enabled:boolean;metadata:AssessmentMetadata;definition:AssessmentDefinition;approved_at?:string;approved_by?:string};
export type AssessmentRecord={id:string;instrument_id:string;client_id:string;therapist_id:number|null;conversation_id:string|null;origin:'self'|'assigned';message:string;status:'pending'|'in_progress'|'completed';consent_at:string|null;sharing_consent:boolean;revision:number;created_at:string;completed_at:string|null;expires_at:string;instrument?:AssessmentInstrument;submission?:AssessmentSubmission|null};
export type AssessmentSubmission={responses:Record<string,number>;score:number|null;result:AssessmentBand|null;updated_at?:string};
export const ASSESSMENT_CONSENT_VERSION='2026-12-12.1';
export function validateDefinition(value:unknown):asserts value is AssessmentDefinition {
 const d=value as AssessmentDefinition;
 if(!d||!['grouped','step'].includes(d.layout)||typeof d.instructions!=='string'||d.instructions.length<10||!Array.isArray(d.questions)||d.questions.length<1||d.questions.length>50||typeof d.requiresSafetyProtocol!=='boolean')throw new Error('Supply an instrument definition with official instructions and 1–50 questions.');
 const ids=new Set<string>();let max=0;
 for(const q of d.questions){
  if(!q||!/^[a-z][a-z0-9_]{0,30}$/.test(q.id)||ids.has(q.id)||typeof q.text!=='string'||!q.text.trim()||q.text.length>1500||typeof q.required!=='boolean'||typeof q.scored!=='boolean'||!['frequency','cards','yesno','severity'].includes(q.format)||!Array.isArray(q.choices)||q.choices.length<2||q.choices.length>10)throw new Error('Question IDs, exact wording, formats, and response options must be valid.');
  ids.add(q.id);const values=new Set<number>();
  for(const option of q.choices){if(!Number.isInteger(option.value)||option.value<0||option.value>100||values.has(option.value)||!Number.isInteger(option.score)||option.score<0||option.score>100||typeof option.label!=='string'||!option.label.trim())throw new Error('Response values and scores must be unique non-negative integers with labels.');values.add(option.value);}
  if(q.scored){if(!q.required)throw new Error('Every scored item must be required.');max+=Math.max(...q.choices.map(c=>c.score));}
 }
 if(d.maxScore!==max||!Number.isInteger(max)||max<1||!Array.isArray(d.bands)||!d.bands.length)throw new Error('Maximum score and interpretation ranges must match the scoring rules.');
 let next=0;
 for(const band of d.bands){if(band.min!==next||!Number.isInteger(band.max)||band.max<band.min||!band.label||!band.summary||!band.next||/you (have|are diagnosed)/i.test(band.summary))throw new Error('Interpretation bands must cover the score range without gaps or diagnostic claims.');next=band.max+1;}
 if(next!==max+1)throw new Error('Interpretation bands must cover every possible score.');
 if(d.resultMode&& !['sum','profile'].includes(d.resultMode))throw new Error('Unsupported result mode.');
 if(d.resultMode==='profile'&&!d.subscales?.length)throw new Error('A profile requires official subscales.');
 const scaleIds=new Set<string>();for(const s of d.subscales||[]){if(!/^[a-z][a-z0-9_]{0,30}$/.test(s.id)||scaleIds.has(s.id)||!s.label||!['sum','mean'].includes(s.method)||!s.items.length||new Set(s.items).size!==s.items.length||s.items.some(id=>!d.questions.some(q=>q.id===id&&q.scored)))throw new Error('Invalid subscale scoring key.');scaleIds.add(s.id);}
}
export function scoreAssessment(definition:AssessmentDefinition,responses:unknown,complete=true){
 validateDefinition(definition);
 if(!responses||typeof responses!=='object'||Array.isArray(responses))throw new Error('Answers must be an object keyed by question.');
 const answers=responses as Record<string,unknown>;let total=0;
 for(const key of Object.keys(answers)){const q=definition.questions.find(item=>item.id===key);if(!q||!q.choices.some(option=>option.value===answers[key]))throw new Error('An answer is outside the official response options.');}
 for(const q of definition.questions){const answer=answers[q.id];if(answer===undefined){if(complete&&q.required)throw new Error('Please answer every required question before submitting.');continue;}if(q.scored)total+=q.choices.find(c=>c.value===answer)!.score;}
 const band=complete?definition.bands.find(b=>total>=b.min&&total<=b.max)!:null;
 const profiles=complete?(definition.subscales||[]).map(s=>{const items=s.items.map(id=>definition.questions.find(q=>q.id===id)!);const sum=items.reduce((n,q)=>n+q.choices.find(o=>o.value===answers[q.id])!.score,0);const max=items.reduce((n,q)=>n+Math.max(...q.choices.map(o=>o.score)),0);return {id:s.id,label:s.label,score:Math.round(sum/(s.method==='mean'?items.length:1)*100)/100,max:max/(s.method==='mean'?items.length:1)};}):[];
 return {score:complete&&definition.resultMode!=='profile'?total:null,result:band?{...band,...(profiles.length?{profiles}:{})}:null};
}
export function validateMetadata(value:unknown):asserts value is AssessmentMetadata {
 const m=value as AssessmentMetadata;
 if(!m||['name','category','developer','description','population','language','ethiopianEvidence','languageLimitation','license','scoringNote'].some(key=>typeof m[key as keyof AssessmentMetadata]!=='string'||!String(m[key as keyof AssessmentMetadata]).trim())||!Number.isInteger(m.minimumAge)||m.minimumAge<18||!Number.isInteger(m.minutes)||m.minutes<1||m.minutes>90||!Array.isArray(m.references)||!m.references.length)throw new Error('Complete the developer, population, language, evidence, licensing, and scoring metadata. Only adult instruments are supported.');
 for(const url of [m.sourceUrl,m.licenseUrl,...m.references.map(r=>r.url)]){if(typeof url!=='string'||!url.startsWith('https://')||url.length>2000)throw new Error('Use secure source, license, and evidence links.');new URL(url);}
}
