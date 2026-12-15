export const packageOptions = [
 {kind:'comprehensive',title:'Comprehensive Care.',detail:'250 texts + 15 voice min',rate:'Best balance of text & voice',note:'Deep reflective texting with voice notes whenever speaking feels right.',recommended:true},
 {kind:'combined',title:'A little of both.',detail:'100 texts + 60 voice min',rate:'3 ETB/text · 12 ETB/voice min',note:'Full flexibility between written thoughts and longer voice conversations.',recommended:false},
 {kind:'text',title:'Write it out.',detail:'100 text messages',rate:'3.00 ETB / message',note:'Quiet space to put your thoughts into words at your own rhythm.',recommended:false},
 {kind:'voice',title:'Say it your way.',detail:'60 voice minutes',rate:'12.00 ETB / minute',note:'Send private voice notes billed strictly by the recorded second.',recommended:false},
] as const;
export type PackageKind=(typeof packageOptions)[number]['kind'];
export type CheckoutKind=PackageKind|'debt';
export function isCheckoutKind(value:unknown):value is CheckoutKind{return value==='debt'||packageOptions.some(item=>item.kind===value);}
export function checkoutPath(kind:CheckoutKind){return '/packages/checkout?kind='+kind;}
