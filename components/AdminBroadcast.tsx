'use client';
/* eslint-disable @next/next/no-img-element -- Attachment previews use local, temporary blob URLs. */
import {useCallback,useEffect,useRef,useState} from 'react';
import {Send,Eye,CheckCircle,MessageCircle,ImagePlus,Film,X,LoaderCircle} from 'lucide-react';
import type {Therapist} from '@/lib/data';
import {CHANNEL_ALBUM_MAX,postActions,postCaptionLength} from '@/lib/channel-post';
import {channelMediaSpec,channelMediaType,MEDIA_CAPTION_LIMIT} from '@/lib/channel-media';
import {getSupabase} from '@/lib/supabase';
import PublishedBroadcasts from './PublishedBroadcasts';
type AdminRequest=(init?:RequestInit,secret?:string,path?:string)=>Promise<Response>;
type Attachment={path:string;name:string;type:'photo'|'video';url:string;size:number;ready:boolean};
type SignedUpload={path:string;token:string};

export default function AdminBroadcast({people,adminRequest}:{people:Therapist[];adminRequest:AdminRequest}) {
 const [kind,setKind]=useState('general'),[therapist,setTherapist]=useState('');
 const [title,setTitle]=useState('A space to be heard');
 const [body,setBody]=useState('Connect with a mental health professional at your own pace. Explore specialties and languages, start a private text or voice conversation, or request an online or in-person appointment.');
 const [draft,setDraft]=useState(''),[saved,setSaved]=useState(false),[status,setStatus]=useState('');
 const [busy,setBusy]=useState<'upload'|'remove'|'preview'|'publish'|'connection'|null>(null);
 const [media,setMedia]=useState<Attachment[]>([]);
 const previewUrls=useRef(new Set<string>());
 const [channel,setChannel]=useState<{title:string;canPost:boolean;canLaunch:boolean;discussionUrl?:string|null}|null>(null);
 const [connectionError,setConnectionError]=useState(false);
 const [publishedRefresh,setPublishedRefresh]=useState(0);
 useEffect(()=>{
  const urls=previewUrls.current;
  return()=>{urls.forEach(url=>URL.revokeObjectURL(url));urls.clear();};
 },[]);
 useEffect(()=>{
  let alive=true;
  void adminRequest({},undefined,'/api/admin/broadcast').then(r=>r.json()).then(data=>{
   if(alive){if(data.error){setStatus(data.error);setConnectionError(true);}else setChannel(data);}
  }).catch(()=>{if(alive){setConnectionError(true);setStatus('Could not check the channel connection. Reopen this section to try again.');}});
  return()=>{alive=false;};
 // Check once when the publishing studio opens.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 const request=useCallback(async (input:Record<string,unknown>)=>{
  const response=await adminRequest({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)},undefined,'/api/admin/broadcast');
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||'Could not save this post.');
  return data;
 },[adminRequest]);
 async function checkConnection(){
  if(busy)return;setBusy('connection');
  try{
   const response=await adminRequest({},undefined,'/api/admin/broadcast');const data=await response.json();
   if(!response.ok)throw new Error(data.error || 'Could not check the connection.');
   setChannel(data);setConnectionError(false);setStatus(data.canLaunch?'Direct Mini App launch is ready.':'Enable the Main Mini App in BotFather, then check again.');
  }catch(error){setStatus(error instanceof Error?error.message:'Could not check the connection.');}
  finally{setBusy(null);}
 }
 const edit=()=>{setSaved(false);setStatus('');};
 function template(next:string){
  setKind(next);edit();
  setTitle(next==='therapist'?'Meet your psychologist':next==='care'?'Make room for a check-in':'A space to be heard');
  setBody(next==='care'?'Pause for a moment and notice how you are feeling. You can explore professional support in a private space, in your preferred language, at a pace that feels right for you.':next==='therapist'?'Get to know this practitioner’s approach, specialties and languages. Start a confidential text or voice conversation, or request a session using the buttons below.':'Connect with a mental health professional at your own pace. Explore specialties and languages, start a private text or voice conversation, or request an online or in-person appointment.');
 }
 async function attach(files:File[]) {
  if(busy||!files.length)return;
  setBusy('upload');setStatus('');
  try {
   if(media.length+files.length>CHANNEL_ALBUM_MAX)throw new Error('Choose up to 10 photos for one album.');
   const specs=files.map(file=>channelMediaSpec(file.type,file.size));
   if(media.length+files.length>1&&[...media,...specs].some(item=>item.type==='video'))throw new Error('Choose an album of photos or one MP4 video.');
   for(const [index,file] of files.entries()){
    const spec=specs[index];
    if(channelMediaType(new Uint8Array(await file.slice(0,512).arrayBuffer()))!==spec.contentType)throw new Error('Choose a valid JPG, PNG or MP4 file.');
    if(spec.type==='photo'){
     const image=await createImageBitmap(file);
     const invalid=image.width+image.height>10000||Math.max(image.width/image.height,image.height/image.width)>20;
     image.close();
     if(invalid)throw new Error('Photos must fit within 10,000 combined pixels in width and height and a 20:1 aspect ratio.');
    }
   }
   const db=getSupabase();if(!db)throw new Error('Uploads are awaiting setup.');
   const upload=await request({action:'upload',id:draft||undefined,files:specs});
   setDraft(upload.id);setSaved(false);
   const attachments:Attachment[]=[];
   const uploads=upload.uploads as SignedUpload[];
   for(let offset=0;offset<uploads.length;offset+=3){
    const results=await Promise.all(uploads.slice(offset,offset+3).map(async (item,i)=>{
     const file=files[offset+i],spec=specs[offset+i];
     let ready=false;
     try {
      const {error}=await db.storage.from(upload.bucket).uploadToSignedUrl(item.path,item.token,file,{contentType:spec.contentType});
      ready=!error;
     }catch{/* Keep the failed file visible so it can be removed. */}
     const url=URL.createObjectURL(file);previewUrls.current.add(url);
     return {path:item.path,name:file.name,type:spec.type,size:file.size,url,ready};
    }));
    attachments.push(...results);
   }
   setMedia(current=>[...current,...attachments]);
   setStatus(attachments.every(item=>item.ready)?'Attachments ready. Save your preview to review the caption.':'Some uploads failed. Remove the flagged files and select them again.');
  }catch(error){
   setStatus(error instanceof Error?error.message:'The file could not be uploaded.');
  }finally{setBusy(null);}
 }
 function release(file:Attachment){
  previewUrls.current.delete(file.url);URL.revokeObjectURL(file.url);
 }
 async function removeMedia(file:Attachment){
  if(busy)return;setBusy('remove');setStatus('');
  try {await request({action:'detach',id:draft,paths:[file.path]});release(file);setMedia(current=>current.filter(item=>item.path!==file.path));setSaved(false);}
  catch(error){setStatus(error instanceof Error?error.message:'Could not remove this attachment.');}
  finally{setBusy(null);}
 }
 async function submit(action:'preview'|'publish') {
  if(busy)return;setBusy(action);setStatus('');
  try {
   const data=await request({action,id:draft||undefined,title,body,therapistId:kind==='therapist'?Number(therapist):null});
   if(action==='preview'){setDraft(data.id);setSaved(true);setStatus('Preview saved. Review the post before publishing.');}
   else {setStatus('Published to your official Telegram channel.');setDraft('');setSaved(false);media.forEach(release);setMedia([]);setPublishedRefresh(value=>value+1);}
  }catch(error){setStatus(error instanceof Error?error.message:'Please try again.');}
  finally{setBusy(null);}
 }
 const actions=postActions(kind==='therapist' && therapist?Number(therapist):null,channel?.discussionUrl);
 const album=media.length>1;
 const captionLength=postCaptionLength(title.trim(),body.trim());
 const tooLong=media.length>0&&captionLength>MEDIA_CAPTION_LIMIT;
 const failedUpload=media.some(item=>!item.ready);
 const canAdd=media.length<CHANNEL_ALBUM_MAX&&!media.some(item=>item.type==='video');
 return <section className="publishing-studio">
  <div className="studio-heading"><div><span className="eyebrow">OFFICIAL CHANNEL</span><h2>Publishing studio</h2><p>Thoughtful announcements. A clear next step.</p></div><span className="channel-connection"><CheckCircle size={16}/>{channel?.canPost?channel.title:channel?'Posting permission required':connectionError?'Connection unavailable':'Checking channel connection…'}</span></div>
  {channel && !channel.canLaunch && <div className="studio-launch-setup" role="status"><div><strong>Connect direct Mini App launch</strong><p>In BotFather, enable your bot’s Main Mini App and set its URL to the Addis platform. Your channel buttons will then open the app directly.</p></div><a href="https://t.me/BotFather" target="_blank" rel="noopener noreferrer">Open BotFather ↗</a><button type="button" disabled={Boolean(busy)} onClick={()=>void checkConnection()}>{busy==='connection'?'Checking…':'Check connection'}</button></div>}
  <div className="studio-grid"><form onSubmit={e=>{e.preventDefault();void submit('preview');}} className="studio-editor">
   <fieldset disabled={Boolean(busy)} className="studio-fields">
    <label>Post type<select value={kind} onChange={e=>template(e.target.value)}><option value="general">General announcement</option><option value="therapist">Introduce a practitioner</option><option value="care">Wellbeing & community</option></select></label>
    {kind==='therapist' && <label>Practitioner<select required value={therapist} onChange={e=>{setTherapist(e.target.value);edit();const p=people.find(p=>p.id===Number(e.target.value));if(p)setTitle(`Meet ${p.name}`);}}><option value="">Choose a practitioner</option>{people.filter(p=>!p.badge).map(p=><option key={p.id} value={p.id}>{p.name} · {p.title}</option>)}</select></label>}
    <label>Heading<input required maxLength={120} value={title} onChange={e=>{setTitle(e.target.value);edit();}}/></label>
    <div className="studio-media-control">
     <div className="studio-media-title"><strong>Photos or video</strong><span>{media.length?album?`${media.length} / 10 photos`:'1 attachment':'Optional'}</span></div>
     {canAdd&&<label className={`studio-media-upload ${busy==='upload'?'is-uploading':''}`}>
      {busy==='upload'?<LoaderCircle size={24} className="spin"/>:<ImagePlus size={24}/>}
      <span><strong>{busy==='upload'?'Uploading attachments…':media.length?'Add more photos':'Add photos or a video'}</strong><small>Up to 10 JPG or PNG photos, 5 MB each, or one MP4 up to 20 MB</small></span>
      <input aria-label="Upload photos or one video" type="file" multiple accept={media.length?'image/jpeg,image/png':'image/jpeg,image/png,video/mp4'} onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value='';void attach(files);}}/>
     </label>}
     {media.map((file,index)=><div className="studio-attachment" key={file.path}>
      {file.type==='video'?<Film size={18}/>:<img src={file.url} alt="" className="studio-attachment-thumb"/>}
      <div><strong>{file.name}</strong><small>{file.ready?'Ready to attach':'Upload failed · remove and retry'}</small></div>
      <button type="button" aria-label={`Remove attachment ${index+1}: ${file.name}`} onClick={()=>void removeMedia(file)}><X size={18}/></button>
     </div>)}
    </div>
    <label>{album?'Shared caption':media.length?'Caption':'Message'}<textarea required rows={7} maxLength={2800} value={body} onChange={e=>{setBody(e.target.value);edit();}}/><small className={tooLong?'studio-limit-error':''}>{media.length?`${captionLength.toLocaleString()} / 1,024 · includes heading and footer`:`${body.length.toLocaleString()} / 2,800`}</small></label>
    {tooLong && <p role="alert" className="studio-limit-error">Shorten the caption to fit Telegram’s 1,024-character limit.</p>}
    <div className="studio-submit"><button type="submit" disabled={tooLong||failedUpload} className="solid"><Eye size={16}/>{busy==='preview'?'Saving…':'Save preview'}</button>{saved && <button type="button" className="solid" disabled={!channel?.canPost || !channel.canLaunch || tooLong||failedUpload} onClick={()=>void submit('publish')}><Send size={16}/>{busy==='publish'?'Publishing…':'Publish to channel'}</button>}</div>
   </fieldset>
   {status && <p role="status" className="notice">{status}</p>}
  </form><div className="studio-preview"><span className="eyebrow"><MessageCircle size={14}/> TELEGRAM PREVIEW</span><article className="telegram-post-preview"><header><span>AP</span><div><strong>Addis Psychology</strong><small>Official channel</small></div></header>
   {!!media.length&&<div className={`telegram-media-preview${album?' telegram-album-preview':''}`}>
    {media.map((file,index)=>file.type==='video'?<video key={file.path} src={file.url} controls playsInline preload="metadata" aria-label="Channel video preview"/>:<img key={file.path} src={file.url} alt={`Attachment ${index+1}: ${file.name}`}/>)}
    <span>{album?`${media.length} PHOTOS`:media[0].type==='video'?'VIDEO':'PHOTO'}</span>
   </div>}
   <strong className="telegram-brand">ADDIS PSYCHOLOGY</strong><em>ድጋፍ። በእርስዎ ምርጫ።</em><h3>{title}</h3><p>{body}</p><footer>Professional support. Space to be heard.</footer></article>
   <div className="telegram-preview-buttons">{actions.map((row,i)=><div key={i}>{row.map(button=>
    'url' in button
     ? <a key={button.text} href={button.url} target="_blank" rel="noopener noreferrer">{button.text} ↗</a>
     : <span key={button.text}>{button.text} ↗</span>
   )}</div>)}</div>
   <small className="studio-preview-note">{album?'Photos, caption and buttons appear together in one Telegram post.':'Save the preview after each change.'}</small></div></div>
  <PublishedBroadcasts request={request} refresh={publishedRefresh}/>
 </section>;
}
