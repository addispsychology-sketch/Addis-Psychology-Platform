import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const module={exports:{}};
new Function('require','module','exports',ts.transpileModule(readFileSync(new URL('../lib/ui-sounds.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(()=>({nativeApp:()=>false}),module,module.exports);
const {Soundscape}=module.exports;
function context(){const nodes=[];return {nodes,state:'suspended',currentTime:0,destination:{},async resume(){this.state='running';},async close(){this.state='closed';},createOscillator(){const node={frequency:{value:0},connect(){},disconnect(){},start(){this.started=true;},stop(){this.stopped=true;}};nodes.push(node);return node;},createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){}},connect(){},disconnect(){}};}};}
test('call sounds wait for user interaction, survive duplicate state events, and stop when muted or ended',async()=>{
 const audio=context(),sounds=new Soundscape(()=>audio);
 try{
  sounds.call({id:'call',phase:'outgoing'});assert.equal(audio.nodes.length,0);
  await sounds.unlock();assert.equal(audio.nodes.length,1);
  sounds.call({id:'call',phase:'outgoing'});assert.equal(audio.nodes.length,1,'heartbeats must not restart the ring');
  sounds.call({id:'call',phase:'connected'});assert.equal(audio.nodes[0].stopped,true);assert.equal(audio.nodes.length,3);
  sounds.notify('message','during-call');assert.equal(audio.nodes.length,3,'messages must not interrupt a live conversation');
  sounds.call({id:'call',phase:'ended'});assert.equal(audio.nodes.length,5);
  sounds.call({id:'call',phase:'ended'});assert.equal(audio.nodes.length,5,'hangup sounds once');
  sounds.call({id:'second',phase:'incoming'});assert.equal(audio.nodes.length,9);
  sounds.enable(false);assert.ok(audio.nodes.every(node=>node.stopped));
  sounds.call({id:'second',phase:'ended'});assert.equal(audio.nodes.length,9);
 }finally{sounds.dispose();}
 assert.equal(audio.state,'closed');
});
test('notification sounds are deduplicated, throttled, and tolerate blocked audio',async()=>{
 let now=0;const audio=context(),sounds=new Soundscape(()=>audio,()=>now);
 try{await sounds.unlock();sounds.notify('message','one');assert.equal(audio.nodes.length,2);now=2000;sounds.notify('message','one');assert.equal(audio.nodes.length,2);sounds.notify('message','two');sounds.notify('popup','online');assert.equal(audio.nodes.length,4);sounds.enable(false);now=4000;sounds.notify('message','three');assert.equal(audio.nodes.length,4);}finally{sounds.dispose();}
 const unavailable=new Soundscape(()=>{throw new Error('Audio unavailable');});await unavailable.unlock();unavailable.notify('message','test');unavailable.dispose();
});
