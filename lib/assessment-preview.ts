import type {PreviewInstrument} from './assessment-preview-data';
import {scoreAssessment} from './assessments';
export function previewQuestions(instrument:PreviewInstrument,answers:Record<string,number>){
 const gate=instrument.gate;
 return instrument.definition.questions.filter(q=>!gate||answers[gate.question]!==gate.stopValue||q.id===gate.question);
}
export function previewOutcome(instrument:PreviewInstrument,answers:Record<string,number>){
 if(instrument.hideScore)return null;
 const gate=instrument.gate;
 if(gate&&answers[gate.question]===gate.stopValue)return {score:0,result:instrument.definition.bands[0]};
 return scoreAssessment(instrument.definition,answers);
}
