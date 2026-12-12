export type MessageRun={kind:'text';text:string}|{kind:'bold'|'italic'|'both'|'strike'|'code';children:MessageRun[]};
const formats=[['***','both'],['**','bold'],['~~','strike'],['*','italic'],['\x60','code']] as const;
export function parseMessageText(value:string):MessageRun[]{
 let work=0;
 function parse(start:number,closing='',depth=0):{runs:MessageRun[];next:number;closed:boolean}{
  const runs:MessageRun[]=[];let plain='',i=start;
  const flush=()=>{if(plain){runs.push({kind:'text',text:plain});plain='';}};
  while(i<value.length){
   if(++work>20000){plain+=value.slice(i);i=value.length;break;}
   if(closing&&value.startsWith(closing,i)){flush();return {runs,next:i+closing.length,closed:true};}
   const format=depth<24?formats.find(([mark])=>value.startsWith(mark,i)):undefined;
   if(format){const [mark,kind]=format;
    if(kind==='code'){const end=value.indexOf(mark,i+mark.length);if(end>i+mark.length){flush();runs.push({kind,children:[{kind:'text',text:value.slice(i+mark.length,end)}]});i=end+mark.length;continue;}}
    else {const inside=parse(i+mark.length,mark,depth+1);if(inside.closed&&inside.runs.length){flush();runs.push({kind,children:inside.runs});i=inside.next;continue;}}
    plain+=mark;i+=mark.length;continue;
   }
   plain+=value[i++];
  }
  flush();return {runs,next:i,closed:!closing};
 }
 return parse(0).runs;
}
