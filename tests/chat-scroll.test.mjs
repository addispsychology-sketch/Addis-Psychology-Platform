import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
test('opening a room reaches latest messages after layout and preserves deliberate history reading',()=>{
 let cursor=0,prior,cleanup,frame,resize,disconnected=0;const refs=[],listeners=new Map(),scrolls=[];
 const react={useRef(value){return refs[cursor++]??=( {current:value} );},useEffect(fn,deps){if(!prior||deps.some((v,n)=>v!==prior[n])){cleanup?.();cleanup=fn();prior=deps;}}};
 const pane={scrollHeight:1200,scrollTop:0,clientHeight:400,children:[{}],scrollTo(options){this.scrollTop=options.top;scrolls.push(options.top);},addEventListener(event,fn){listeners.set(event,fn);},removeEventListener(event){listeners.delete(event);}};
 const end={current:{parentElement:pane}};
 class Observer{constructor(fn){resize=fn;}observe(){}disconnect(){disconnected++;}}
 const output=ts.transpileModule(readFileSync(new URL('../lib/useLatestMessage.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const loaded={exports:{}};new Function('require','module','exports','requestAnimationFrame','cancelAnimationFrame','ResizeObserver',output)(()=>react,loaded,loaded.exports,fn=>{frame=fn;return 1;},()=>{},Observer);
 function render(room,revision,open=true){cursor=0;loaded.exports.useLatestMessage(end,room,revision,open);frame?.();frame=null;}
 render('therapist-a','m1');assert.equal(scrolls.at(-1),1200);
 pane.scrollHeight=1400;resize();assert.equal(scrolls.at(-1),1400,'late audio/card layout stays at latest');
 pane.scrollTop=200;listeners.get('scroll')();const before=scrolls.length;render('therapist-a','m2');assert.equal(scrolls.length,before,'new messages do not drag readers away from older messages');
 render('therapist-b','m1');assert.equal(scrolls.at(-1),1400,'a different room always opens at latest');
 render('therapist-b','m1',false);pane.scrollTop=0;render('therapist-b','m1',true);assert.equal(scrolls.at(-1),1400,'mobile room reopening restores latest after list view');
 cleanup?.();assert.ok(disconnected>=3);assert.equal(listeners.size,0);
});
