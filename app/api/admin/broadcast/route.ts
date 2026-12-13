import {authorizeAdmin} from '@/lib/admin-auth';
import {apiError} from '@/lib/server-services';
import {telegram,miniLink,TelegramRejectedError,mainMiniAppReady,requireDirectMiniApp} from '@/lib/telegram-server';
import {announcementChannel} from '@/lib/channel-server';
import {albumCaptionLength,CHANNEL_ALBUM_MAX,postActions,postText,postCaptionLength,telegramPhotoAlbum} from '@/lib/channel-post';
import {CHANNEL_MEDIA_BUCKET,MEDIA_CAPTION_LIMIT,channelMediaSpec,channelMediaType} from '@/lib/channel-media';
import type {SupabaseClient} from '@supabase/supabase-js';

export const maxDuration = 60;

type MediaPost = {media_path:string|null;media_mime:string|null;media_size:number|null;media_type:'photo'|'video'|null};
type MediaItem = {path:string;mime:string;size:number;type:'photo'|'video'};
type StoredMedia = MediaPost & {media_items:MediaItem[]};

function attachments(post:StoredMedia):MediaItem[] {
 if(post.media_items.length)return post.media_items;
 if(!post.media_path||!post.media_type||!post.media_mime||post.media_size===null)return [];
 return [{path:post.media_path,mime:post.media_mime,size:post.media_size,type:post.media_type}];
}

function checkCaption(media:MediaItem[],title:string,body:string,therapist:number|null) {
 if(!media.length)return;
 const length=media.length>1?albumCaptionLength(title,body,therapist):postCaptionLength(title,body);
 if(length>MEDIA_CAPTION_LIMIT)throw new Error('Shorten the caption to fit Telegram’s 1,024-character limit, including the heading, footer and any album links.');
}

async function verifiedMedia(db:SupabaseClient,item:MediaItem) {
 const bucket=db.storage.from(CHANNEL_MEDIA_BUCKET);
 const {data:info,error}=await bucket.info(item.path);
 if(error || !info)throw new Error('The media upload is incomplete. Please upload the file again.');
 const spec=channelMediaSpec(info.contentType || '',Number(info.size));
 if(spec.type!==item.type || spec.contentType!==item.mime || spec.size!==Number(item.size))throw new Error('The uploaded media does not match this draft. Upload the file again.');
 const {data:link,error:linkError}=await bucket.createSignedUrl(item.path,600);
 if(linkError || !link)throw new Error('Unable to prepare this attachment. Please try again.');
 // Only inspect the file header; large videos never pass through the function.
 const response=await fetch(link.signedUrl,{headers:{Range:'bytes=0-511'},signal:AbortSignal.timeout(10000)});
 const reader=response.body?.getReader();
 if(!response.ok || !reader)throw new Error('Unable to check this attachment. Please try again.');
 const {value}=await reader.read();
 await reader.cancel();
 if(!value || channelMediaType(value.slice(0,512))!==spec.contentType)throw new Error('Choose a valid JPG, PNG or MP4 file.');
 return {type:spec.type,url:link.signedUrl};
}

export async function GET(request:Request) {
 try {
  await authorizeAdmin(request);
  const channel=await announcementChannel();
  const [chat,bot]=await Promise.all([telegram('getChat',{chat_id:channel}),telegram('getMe',{})]);
  const member=await telegram('getChatMember',{chat_id:channel,user_id:bot.id});
  return Response.json({title:chat.title,canPost:member.status==='creator' || member.status==='administrator' && member.can_post_messages===true,canLaunch:mainMiniAppReady(bot)});
 } catch(error){return apiError(error);}
}

export async function POST(request:Request) {
 try {
  const {user,db}=await authorizeAdmin(request);
  const input=await request.json();
  if(input.action==='upload') {
   const files: {contentType:string;size:number}[]=Array.isArray(input.files)?input.files:[input];
   if(!files.length||files.length>CHANNEL_ALBUM_MAX)throw new Error('Choose up to 10 photos.');
   const specs=files.map(file=>channelMediaSpec(file?.contentType,Number(file?.size)));
   const id=input.id||crypto.randomUUID();
   const {data:post}=input.id?await db.from('channel_posts').select('*').eq('id',id).eq('actor',user.id).eq('status','draft').single():{data:null};
   if(input.id&&!post)throw new Error('This draft is no longer available. Save a new preview.');
   const current=post?attachments(post):[];
   const count=current.length+specs.length;
   if(count>CHANNEL_ALBUM_MAX)throw new Error('A Telegram album can have up to 10 photos.');
   if(count>1&&[...current,...specs].some(item=>item.type==='video'))throw new Error('Choose an album of photos or one MP4 video.');
   const bucket=db.storage.from(CHANNEL_MEDIA_BUCKET);
   const uploads=await Promise.all(specs.map(async spec=>{
    const path=`${user.id}/${id}/${crypto.randomUUID()}.${spec.extension}`;
    const {data,error}=await bucket.createSignedUploadUrl(path);
    if(error||!data)throw new Error('Unable to prepare the uploads. Please try again.');
    return {path,mime:spec.contentType,size:spec.size,type:spec.type,token:data.token};
   }));
   const media_items=[...current,...uploads.map(({path,mime,size,type})=>({path,mime,size,type}))];
   if(post){
    const {data}=await db.from('channel_posts').update({title:'',body:'',media_items,media_path:null,media_type:null,media_mime:null,media_size:null})
     .eq('id',id).eq('actor',user.id).eq('status','draft').eq('media_items',JSON.stringify(post.media_items)).select('id').throwOnError();
    if(!data?.length)throw new Error('This draft changed. Reopen the composer and try again.');
   }else{
    const first=media_items[0];
    const fields=Array.isArray(input.files)?{media_items}:{media_path:first.path,media_type:first.type,media_mime:first.mime,media_size:first.size};
    await db.from('channel_posts').insert({id,actor:user.id,title:'',body:'',...fields}).throwOnError();
   }
   return Response.json({id,bucket:CHANNEL_MEDIA_BUCKET,uploads,...(uploads.length===1?{path:uploads[0].path,token:uploads[0].token}:{})});
  }
  if(input.action==='detach' || input.action==='discard') {
   const {data:post,error}=await db.from('channel_posts').select('*').eq('id',input.id).eq('actor',user.id).eq('status','draft').single();
   if(error || !post)throw new Error('Only an unpublished draft can be changed.');
   const media=attachments(post);
   const remove=Array.isArray(input.paths)&&input.action==='detach'?media.filter(item=>input.paths.includes(item.path)):media;
   const keep=media.filter(item=>!remove.includes(item));
   const change=input.action==='discard'?db.from('channel_posts').delete():db.from('channel_posts').update({
    title:'',body:'',media_items:keep,media_path:null,media_type:null,media_mime:null,media_size:null,
   });
   const {data}=await change.eq('id',post.id).eq('actor',user.id).eq('status','draft').eq('media_items',JSON.stringify(post.media_items)).select('id').throwOnError();
   if(!data?.length)throw new Error('This draft changed. Reopen the composer and try again.');
   if(remove.length)await db.storage.from(CHANNEL_MEDIA_BUCKET).remove(remove.map(item=>item.path));
   return Response.json({ok:true});
  }
  if(input.action==='preview') {
   const title=typeof input.title==='string'?input.title.trim():'';
   const body=typeof input.body==='string'?input.body.trim():'';
   if(!title || title.length>120 || !body || body.length>2800)throw new Error('Add a heading and a message of up to 2,800 characters.');
   const therapist=input.therapistId?Number(input.therapistId):null;
   if(therapist) {
    const {data}=await db.from('practitioners').select('id').eq('id',therapist).eq('approved',true).single();
    if(!data)throw new Error('Select an approved practitioner.');
   }
   const id=input.id || crypto.randomUUID();
   if(input.id) {
    const {data:post}=await db.from('channel_posts').select('*').eq('id',id).eq('actor',user.id).eq('status','draft').single();
    if(!post)throw new Error('Draft not found. Create a new preview.');
    const media=attachments(post);
    checkCaption(media,title,body,therapist);
    await Promise.all(media.map(item=>verifiedMedia(db,item)));
    const {data:saved}=await db.from('channel_posts').update({title,body,therapist_id:therapist}).eq('id',id).eq('status','draft').eq('media_items',JSON.stringify(post.media_items)).select('id').throwOnError();
    if(!saved?.length)throw new Error('This draft was already submitted.');
   } else await db.from('channel_posts').insert({id,actor:user.id,title,body,therapist_id:therapist}).throwOnError();
   return Response.json({id,title,body,actions:postActions(therapist)});
  }
  if(input.action!=='publish')throw new Error('Choose preview or publish.');
  const channel=await announcementChannel();
  const {data:post}=await db.from('channel_posts').select('*').eq('id',input.id).eq('actor',user.id).single();
  if(!post || !post.title || !post.body)throw new Error('Draft not found. Save your preview first.');
  if(post.status==='published')return Response.json({ok:true,messageId:post.telegram_message_id});
  await requireDirectMiniApp();
  const items=attachments(post);
  checkCaption(items,post.title,post.body,post.therapist_id);
  const media=await Promise.all(items.map(item=>verifiedMedia(db,item)));
  const claimPost=db.from('channel_posts').update({status:'publishing'}).eq('id',post.id).eq('status','draft')
   .eq('title',post.title).eq('body',post.body).eq('media_items',JSON.stringify(post.media_items));
  const {data:claim}=await (post.therapist_id===null?claimPost.is('therapist_id',null):claimPost.eq('therapist_id',post.therapist_id)).select('id');
  if(!claim?.length)throw new Error('This post was already submitted. Check the channel before publishing again.');
  const formatted=postText(post.title,post.body);
  const single=media[0];
  const payload={chat_id:channel,parse_mode:'HTML',reply_markup:{inline_keyboard:postActions(post.therapist_id).map(row=>row.map(button=>({text:button.text,url:miniLink(button.path)})))},...(single?{[single.type]:single.url,caption:formatted,...(single.type==='video'?{supports_streaming:true}:{})}:{text:formatted})};
  let messageId:number;
  try {
   if(media.length>1) {
    const result=await telegram('sendMediaGroup',{chat_id:channel,media:telegramPhotoAlbum(media.map(item=>item.url),post.title,post.body,post.therapist_id,miniLink)});
    messageId=result?.[0]?.message_id;
   }else{
    const result=await telegram(single?(single.type==='photo'?'sendPhoto':'sendVideo'):'sendMessage',payload);
    messageId=result?.message_id;
   }
   if(!Number.isSafeInteger(messageId))throw new Error('Telegram response did not include a message ID.');
  }
  catch(error) {
   // Explicit API rejection is safe to retry. A timed-out delivery may already exist.
   if(error instanceof TelegramRejectedError)await db.from('channel_posts').update({status:'draft'}).eq('id',post.id).eq('status','publishing');
   throw error instanceof TelegramRejectedError?new Error('Telegram rejected this post. Check the attachment and channel permission, then try again.'):new Error('Telegram did not confirm delivery. Check the channel before creating another post.');
  }
  await db.from('channel_posts').update({status:'published',telegram_message_id:messageId}).eq('id',post.id).throwOnError();
  return Response.json({ok:true,messageId});
 }catch(error){return apiError(error);}
}
