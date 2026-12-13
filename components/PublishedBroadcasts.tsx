'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Pencil} from 'lucide-react';
import {MEDIA_CAPTION_LIMIT} from '@/lib/channel-media';
import {postCaptionLength} from '@/lib/channel-post';

type PublishedPost={
 id:string;title:string;body:string;createdAt:string;messageId:number;version:string;
 attachmentCount:number;hasVideo:boolean;showBranding:boolean;boldBody:boolean;
};
type PublishedPage={posts:PublishedPost[];nextOffset:number|null};
type BroadcastRequest=(input:Record<string,unknown>)=>Promise<unknown>;

const dateFormat=new Intl.DateTimeFormat('en-ET',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Addis_Ababa'});

export default function PublishedBroadcasts({request,refresh}:{request:BroadcastRequest;refresh:number}) {
 const [page,setPage]=useState<PublishedPage|null>(null);
 const [editor,setEditor]=useState<PublishedPost|null>(null);
 const [status,setStatus]=useState('');
 const [loadError,setLoadError]=useState('');
 const [busy,setBusy]=useState(false);
 const heading=useRef<HTMLInputElement>(null);
 const editorId=editor?.id;

 useEffect(()=>{
  let active=true;
  void request({action:'published'}).then(result=>{
   if(active){setPage(result as PublishedPage);setLoadError('');}
  }).catch(error=>{
   if(active)setLoadError(error instanceof Error?error.message:'Published posts could not be loaded.');
  });
  return()=>{active=false;};
 },[request,refresh]);

 useEffect(()=>{if(editorId)heading.current?.focus();},[editorId]);

 async function loadPosts(offset=0) {
  if(busy)return;
  setBusy(true);setLoadError('');
  try{
   const data=await request({action:'published',offset}) as PublishedPage;
   setPage(previous=>offset&&previous?{posts:[...previous.posts,...data.posts.filter(post=>!previous.posts.some(row=>row.id===post.id))],nextOffset:data.nextOffset}:data);
   if(!offset){setEditor(null);setStatus('Published posts refreshed.');}
  }catch(error){setLoadError(error instanceof Error?error.message:'Published posts could not be loaded.');}
  finally{setBusy(false);}
 }

 function openEditor(post:PublishedPost) {
  setEditor(post);setStatus('');
 }

 async function save(event:FormEvent<HTMLFormElement>) {
  event.preventDefault();
  if(!editor||busy)return;
  setBusy(true);setStatus('');
  try{
   const {post}=await request({
    action:'edit',id:editor.id,version:editor.version,title:editor.title,body:editor.body,
    showBranding:editor.showBranding,boldBody:editor.boldBody,
   }) as {post:PublishedPost};
   setPage(previous=>previous?{...previous,posts:previous.posts.map(row=>row.id===post.id?post:row)}:previous);
   setEditor(null);setStatus('Changes saved to the original Telegram post.');
  }catch(error){setStatus(error instanceof Error?error.message:'The Telegram post could not be updated.');}
  finally{setBusy(false);}
 }

 const captionLength=editor?postCaptionLength(editor.title.trim(),editor.body.trim(),editor):0;
 const tooLong=Boolean(editor?.attachmentCount)&&captionLength>MEDIA_CAPTION_LIMIT;
 return <section className="studio-published" aria-labelledby="published-broadcast-heading">
  <div className="studio-published-header"><h3 id="published-broadcast-heading">Published posts</h3>
   <button className="studio-secondary" type="button" disabled={busy} onClick={()=>void loadPosts()}>Refresh</button>
  </div>
  {loadError&&<p className="notice" role="alert">{loadError}</p>}
  {!page&&!loadError&&<p role="status">Loading published posts…</p>}
  {page?.posts.length===0&&<p>Posts you publish will appear here.</p>}
  {page?.posts.length?<ul className="studio-published-list">
   {page.posts.map(post=><li key={post.id}>
    <div className="studio-published-row">
     <div><strong>{post.title}</strong><small>{dateFormat.format(new Date(post.createdAt))}
      {post.attachmentCount>0&&` · ${post.hasVideo?'Video':post.attachmentCount===1?'1 photo':`${post.attachmentCount} photos`}`}
     </small></div>
     <button className="studio-secondary" type="button" disabled={busy} aria-expanded={editorId===post.id}
      aria-label={`Edit ${post.title}`} onClick={()=>openEditor(post)}><Pencil size={15} aria-hidden="true"/> Edit</button>
    </div>
    {editor&&editorId===post.id&&<form className="studio-editor studio-published-editor" onSubmit={save}>
     <fieldset className="studio-fields" disabled={busy}>
      <label>Heading<input ref={heading} required maxLength={120} value={editor.title} onChange={event=>setEditor({...editor,title:event.target.value})}/></label>
      <label>{editor.attachmentCount?'Caption':'Message'}
       <textarea required rows={8} maxLength={2800} value={editor.body} onChange={event=>setEditor({...editor,body:event.target.value})}/>
       {editor.attachmentCount>0&&<small className={tooLong?'studio-limit-error':''}>{captionLength.toLocaleString()} / 1,024</small>}
      </label>
      <div className="studio-caption-options">
       <label><input type="checkbox" checked={editor.showBranding} onChange={event=>setEditor({...editor,showBranding:event.target.checked})}/> Show the opening brand lines</label>
       <label><input type="checkbox" checked={editor.boldBody} onChange={event=>setEditor({...editor,boldBody:event.target.checked})}/> Bold the body and closing line</label>
      </div>
      <div className="studio-submit">
       <button type="submit" className="solid" disabled={tooLong}>{busy?'Saving…':'Save changes to Telegram'}</button>
       <button className="studio-secondary" type="button" onClick={()=>{setEditor(null);setStatus('');}}>Cancel</button>
      </div>
     </fieldset>
     {status&&<p className="notice" role="alert">{status}</p>}
    </form>}
   </li>)}
  </ul>:null}
  {page?.nextOffset!=null&&<button className="studio-secondary" type="button" disabled={busy} onClick={()=>void loadPosts(page.nextOffset!)}>Load older posts</button>}
  {!editor&&status&&<p className="notice" role="status">{status}</p>}
 </section>;
}
