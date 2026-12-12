'use client';
import {useRef,useState} from 'react';
import {Check,Pencil,X,Copy,Type} from 'lucide-react';
import {usePlatform,type Message} from './Platform';
import {MessageText,MessageFormatToolbar} from './MessageFormatting';

export default function EditableMessage({message,mine,bodyClass}:{message:Message;mine:boolean;bodyClass:string}) {
 const {editMessage,t,date}=usePlatform();
 const [editing,setEditing]=useState(false),[draft,setDraft]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const saving=useRef(false),editor=useRef<HTMLTextAreaElement>(null);
 const [menu,setMenu]=useState(false),[copied,setCopied]=useState(false),[menuBelow,setMenuBelow]=useState(false);
 const startEdit=()=>{setMenu(false);setDraft(message.text||'');setError('');setEditing(true);};
 const cancel=()=>{if(!saving.current){setEditing(false);setError('');}};
 async function save(){
  if(saving.current || !draft.trim())return;
  if(draft.trim()===message.text){cancel();return;}
  saving.current=true;setBusy(true);setError('');
  const result=await editMessage(message.id,draft);
  saving.current=false;setBusy(false);
  if(result.ok)setEditing(false);else setError(result.error||t('Could not save your edit.','ለውጡን ማስቀመጥ አልተቻለም።'));
 }
 if(editing)return <form className="message-inline-editor" onSubmit={e=>{e.preventDefault();void save();}}>
  <span className="message-edit-heading"><Pencil size={13}/>{t('EDIT MESSAGE','መልዕክት ያስተካክሉ')}</span>
  <MessageFormatToolbar input={editor} value={draft} onChange={setDraft}/><textarea ref={editor} autoFocus aria-label={t('Edit your message','መልዕክትዎን ያስተካክሉ')} value={draft} maxLength={2000} rows={3} disabled={busy} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Escape')cancel();if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();void save();}}}/>
  <div className="message-edit-actions"><small>{draft.length}/2000</small><button type="button" onClick={cancel} disabled={busy}><X size={14}/>{t('Cancel','ሰርዝ')}</button><button className="message-edit-save" disabled={busy||!draft.trim()}><Check size={14}/>{busy?t('Saving…','በማስቀመጥ ላይ…'):t('Save','አስቀምጥ')}</button></div>
  {error&&<small role="alert">{error}</small>}
 </form>;
 return <div className="message-interaction">
 <p className={bodyClass} role="button" tabIndex={0} aria-description="Tap or press to open message actions" aria-haspopup="menu" aria-expanded={menu} onClick={e=>{if(!window.getSelection()?.toString()){const boundary=e.currentTarget.closest('[aria-label="Chat message history"],.therapist-message-stream')?.getBoundingClientRect().top||60;setMenuBelow(e.currentTarget.getBoundingClientRect().top<boundary+75);setMenu(v=>!v);}}} onContextMenu={e=>{e.preventDefault();setMenu(true);}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setMenu(v=>!v);}if(e.key==='Escape')setMenu(false);}}><MessageText text={message.text||''}/></p>
 {message.editedAt&&<small className="message-edited" title={date(message.editedAt)}>Edited</small>}
 {menu&&<><div className="message-menu-dismiss" aria-hidden="true" onClick={()=>setMenu(false)}/><div className={"message-actions-menu"+(menuBelow?" opens-below":"")} role="menu">
 <button role="menuitem" onClick={async()=>{try{await navigator.clipboard.writeText(message.text||'');setCopied(true);setTimeout(()=>{setCopied(false);setMenu(false);},800);}catch{setError('Could not copy. Select the text to copy it.');}}}><Copy size={15}/>{copied?'Copied':'Copy'}</button>
 {mine&&<><button role="menuitem" onClick={startEdit}><Pencil size={15}/>Edit</button><button role="menuitem" onClick={startEdit}><Type size={15}/>Format</button></>}{error&&<small role="alert">{error}</small>}
 </div></>}
 </div>;
}
