'use client';
import {parseMessageText,type MessageRun} from '@/lib/message-text';
import {useEffect,useLayoutEffect,useRef,useState,type RefObject,type KeyboardEvent} from 'react';

/** Only text and our supported inline styles leave the editor. Never store HTML. */
export function serializeMessage(node:Node):string {
 if(node.nodeType===3)return node.textContent||'';
 const el=node as HTMLElement,tag=el.tagName?.toLowerCase();
 if(tag==='br')return '\n';
 const text=Array.from(node.childNodes).reduce((out,child)=>{const tag=(child as HTMLElement).tagName?.toLowerCase();const block=tag==='div'||tag==='p';return out+(block&&out&&!out.endsWith('\n')?'\n':'')+serializeMessage(child);},'');
 const mark=tag==='b'||tag==='strong'?'**':tag==='i'||tag==='em'?'*':tag==='s'||tag==='strike'?'~~':tag==='code'?'`':'';
 return mark&&text?text.split('\n').map(line=>line?mark+line+mark:'').join('\n'):text;
}
function populate(el:HTMLElement,value:string){
 const doc=el.ownerDocument;
 function nodes(runs:MessageRun[]):DocumentFragment{const fragment=doc.createDocumentFragment();for(const run of runs){if(run.kind==='text'){fragment.append(doc.createTextNode(run.text));continue;}const child=doc.createElement(run.kind==='bold'||run.kind==='both'?'strong':run.kind==='italic'?'em':run.kind==='strike'?'s':'code');if(run.kind==='both'){const inner=doc.createElement('em');inner.append(nodes(run.children));child.append(inner);}else child.append(nodes(run.children));fragment.append(child);}return fragment;}
 el.replaceChildren(nodes(parseMessageText(value)));
}
export default function RichMessageEditor({value,onChange,label,placeholder,disabled=false,inputRef,onKeyDown,autoFocus=false}:{value:string;onChange:(v:string)=>void;label:string;placeholder?:string;disabled?:boolean;inputRef?:RefObject<HTMLDivElement|null>;onKeyDown?:(e:KeyboardEvent<HTMLDivElement>)=>void;autoFocus?:boolean}){
 const localRef=useRef<HTMLDivElement>(null),ref=inputRef||localRef,range=useRef<Range|null>(null);
 const [selected,setSelected]=useState(false);
 useLayoutEffect(()=>{const el=ref.current;if(el&&serializeMessage(el)!==value)populate(el,value);},[value,ref]);
 useEffect(()=>{if(autoFocus)ref.current?.focus();},[autoFocus,ref]);
 useEffect(()=>{
  const selectionChanged=()=>{const selection=window.getSelection(),el=ref.current;
   const active=!!el&&!!selection&&!selection.isCollapsed&&el.contains(selection.anchorNode)&&el.contains(selection.focusNode);
   if(active)range.current=selection!.getRangeAt(0).cloneRange();setSelected(active);
  };
  document.addEventListener('selectionchange',selectionChanged);return()=>document.removeEventListener('selectionchange',selectionChanged);
 },[ref]);
 function changed(){const el=ref.current;if(!el)return;const next=serializeMessage(el);if(next.length>2000){populate(el,value);return;}onChange(next);}
 function format(command:string){
  const el=ref.current,selection=window.getSelection();if(!el||!range.current||!selection)return;
  el.focus();selection.removeAllRanges();selection.addRange(range.current);
  // Native editing preserves the browser undo stack, selection and mobile keyboard.
  document.execCommand(command,false);changed();
  if(selection.rangeCount)range.current=selection.getRangeAt(0).cloneRange();
 }
 return <div className="rich-message-wrap">
  {selected&&!disabled&&<div className="selection-format-menu" role="toolbar" aria-label="Format selected text" onMouseDown={e=>e.preventDefault()}>
   <button type="button" title="Bold" onClick={()=>format('bold')}><b>B</b></button><button type="button" title="Italic" onClick={()=>format('italic')}><i>I</i></button><button type="button" title="Strikethrough" onClick={()=>format('strikeThrough')}><s>S</s></button><button type="button" title="Clear formatting" onClick={()=>format('removeFormat')}>Clear</button>
  </div>}
  <div ref={ref} className="rich-message-editor" contentEditable={!disabled} suppressContentEditableWarning role="textbox" aria-label={label} aria-multiline="true" aria-disabled={disabled} data-placeholder={placeholder} onInput={changed} onKeyDown={onKeyDown} onDrop={e=>{e.preventDefault();document.execCommand('insertText',false,e.dataTransfer.getData('text/plain'));changed();}} onPaste={e=>{e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));changed();}}/>
 </div>;
}
