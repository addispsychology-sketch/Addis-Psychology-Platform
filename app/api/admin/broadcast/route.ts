import {authorizeAdmin} from '@/lib/admin-auth';
import {apiError} from '@/lib/server-services';
import {telegram,miniLink,TelegramRejectedError,mainMiniAppReady,requireDirectMiniApp} from '@/lib/telegram-server';
import {announcementChannel} from '@/lib/channel-server';
import {CHANNEL_ALBUM_MAX,escapeTelegram,postActions,postCaptionLength,postText,telegramChannelEdit,telegramChannelPost,telegramDiscussionUrl,type CaptionStyle} from '@/lib/channel-post';
import {CHANNEL_MEDIA_BUCKET,MEDIA_CAPTION_LIMIT,channelMediaSpec,channelMediaType} from '@/lib/channel-media';
import type {SupabaseClient} from '@supabase/supabase-js';

export const maxDuration = 60;

type MediaPost = {media_path:string|null;media_mime:string|null;media_size:number|null;media_type:'photo'|'video'|null};
type MediaItem = {path:string;mime:string;size:number;type:'photo'|'video'};
type StoredMedia = MediaPost & {media_items:MediaItem[]};
type PublishedPost = StoredMedia & {
 id:string;title:string;body:string;created_at:string;therapist_id:number|null;
 telegram_message_id:number;telegram_chat_id:string|null;
 edit_version:string;show_branding:boolean;bold_body:boolean;
};
const publishedFields='id,title,body,created_at,therapist_id,telegram_message_id,telegram_chat_id,edit_version,show_branding,bold_body,media_items,media_path,media_mime,media_type,media_size';
const publishedPageSize=20;

function publishedSummary(post:PublishedPost) {
 return {
  id:post.id,title:post.title,body:post.body,createdAt:post.created_at,messageId:post.telegram_message_id,
  attachmentCount:attachments(post).length,hasVideo:attachments(post).some(item=>item.type==='video'),
  version:post.edit_version,showBranding:post.show_branding,boldBody:post.bold_body,
 };
}

function attachments(post:StoredMedia):MediaItem[] {
 if(post.media_items.length)return post.media_items;
 if(!post.media_path||!post.media_type||!post.media_mime||post.media_size===null)return [];
 return [{path:post.media_path,mime:post.media_mime,size:post.media_size,type:post.media_type}];
}

function checkCaption(media:MediaItem[],title:string,body:string,style?:CaptionStyle) {
 if(!media.length)return;
 if(postCaptionLength(title,body,style)>MEDIA_CAPTION_LIMIT)throw new Error('Shorten the caption to 1,024 characters, including the heading and footer.');
}

function postCopy(input:{title?:unknown;body?:unknown}) {
 const title=typeof input.title==='string'?input.title.trim():'';
 const body=typeof input.body==='string'?input.body.trim().replace(/\r\n/g,'\n'):'';
 if(!title || title.length>120 || !body || body.length>2800)throw new Error('Add a heading and a message of up to 2,800 characters.');
 return {title,body};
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

async function updateTelegramPost(post:PublishedPost,channel:string,media:{type:'photo'|'video';url:string}[],title:string,body:string,style:CaptionStyle) {
 const edit=telegramChannelEdit(post.telegram_message_id,channel,media,title,body,post.therapist_id,miniLink,style,process.env.TELEGRAM_DISCUSSION_URL);
 try {
  const result=await telegram(edit.method,edit.payload);
  if(result?.message_id!==post.telegram_message_id)throw new Error('Telegram did not confirm the edit. Check the channel and try again.');
 }catch(error) {
  if(!(error instanceof TelegramRejectedError))throw error;
  if(error.reason==='unchanged')return;
  if(error.reason!=='media_caption'||edit.method!=='editMessageText')throw error;
  // Old photo albums use a media caption. Their Mini App links live inside that caption.
  const legacyLinks=media.length>1?edit.payload.reply_markup.inline_keyboard.flat():[];
  const labels=legacyLinks.map(button=>button.text).join(' · ');
  const length=postCaptionLength(title,body,style)+(labels?labels.length+2:0);
  if(length>MEDIA_CAPTION_LIMIT)throw new Error('Shorten the caption to fit this older Telegram post’s 1,024-character limit.');
  const links=legacyLinks.map(button=>`<a href="${escapeTelegram(button.url).replace(/"/g,'&quot;')}">${escapeTelegram(button.text)}</a>`).join(' · ');
  try {
   const result=await telegram('editMessageCaption',{
    chat_id:channel,message_id:post.telegram_message_id,parse_mode:'HTML',
    caption:postText(title,body,style)+(links?'\n\n'+links:''),
    ...(links?{}:{reply_markup:edit.payload.reply_markup}),
   });
   if(result?.message_id!==post.telegram_message_id)throw new Error('Telegram did not confirm the edit. Check the channel and try again.');
  }catch(captionError) {
   if(!(captionError instanceof TelegramRejectedError&&captionError.reason==='unchanged'))throw captionError;
  }
 }
}

export async function GET(request:Request) {
 try {
  await authorizeAdmin(request);
  const channel=await announcementChannel();
  const [chat,bot]=await Promise.all([telegram('getChat',{chat_id:channel}),telegram('getMe',{})]);
  const member=await telegram('getChatMember',{chat_id:channel,user_id:bot.id});
  return Response.json({
   title:chat.title,
   canPost:member.status==='creator' || member.status==='administrator' && member.can_post_messages===true,
   canLaunch:mainMiniAppReady(bot),
   discussionUrl:telegramDiscussionUrl(process.env.TELEGRAM_DISCUSSION_URL),
  },{headers:{'Cache-Control':'no-store'}});
 } catch(error){return apiError(error);}
}

export async function POST(request:Request) {
 try {
  const {user,db}=await authorizeAdmin(request);
  const input=await request.json();
  if(input.action==='published') {
   const offset=Number.isSafeInteger(input.offset)&&input.offset>=0?input.offset:0;
   const {data}=await db.from('channel_posts').select(publishedFields).eq('actor',user.id).eq('status','published')
    .not('telegram_message_id','is',null).order('created_at',{ascending:false}).order('id',{ascending:false})
    .range(offset,offset+publishedPageSize).throwOnError();
   const posts=data||[];
   return Response.json({posts:posts.slice(0,publishedPageSize).map(publishedSummary),
    nextOffset:posts.length>publishedPageSize?offset+publishedPageSize:null});
  }
  if(input.action==='edit') {
   const {title,body}=postCopy(input);
   const {data:post}=await db.from('channel_posts').select(publishedFields).eq('id',input.id).eq('actor',user.id)
    .eq('status','published').not('telegram_message_id','is',null).maybeSingle().throwOnError();
   if(!post)throw new Error('This published post is unavailable.');
   if(input.version!==post.edit_version)throw new Error('This post changed. Refresh the list and open it again.');
   const style={
    showBranding:typeof input.showBranding==='boolean'?input.showBranding:post.show_branding,
    boldBody:typeof input.boldBody==='boolean'?input.boldBody:post.bold_body,
   };
   const items=attachments(post);
   checkCaption(items,title,body,style);
   const channel=post.telegram_chat_id||await announcementChannel();
   const media=items.length>1?await Promise.all(items.map(item=>verifiedMedia(db,item))):items.map(item=>({type:item.type,url:''}));
   const now=Date.now();
   const lease=new Date(now+120_000).toISOString();
   const {data:claimed}=await db.from('channel_posts').update({edit_version:lease}).eq('id',post.id).eq('actor',user.id)
    .eq('status','published').eq('edit_version',post.edit_version).lte('edit_version',new Date(now).toISOString()).select('id').throwOnError();
   if(!claimed?.length)throw new Error('This post is being edited or has changed. Refresh the list and try again.');
   try {
    await updateTelegramPost(post,channel,media,title,body,style);
    const {data:updated}=await db.from('channel_posts').update({
     title,body,show_branding:style.showBranding,bold_body:style.boldBody,
     telegram_chat_id:channel,edit_version:new Date().toISOString(),
    }).eq('id',post.id).eq('edit_version',lease).select(publishedFields).single().throwOnError();
    return Response.json({post:publishedSummary(updated)});
   }catch(error) {
    await db.from('channel_posts').update({edit_version:post.edit_version}).eq('id',post.id).eq('edit_version',lease);
    if(error instanceof TelegramRejectedError)throw new Error('Telegram could not edit this post. Check that it still exists and that the bot can edit channel messages.');
    throw error;
   }
  }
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
   const {title,body}=postCopy(input);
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
    checkCaption(media,title,body);
    await Promise.all(media.map(item=>verifiedMedia(db,item)));
    const {data:saved}=await db.from('channel_posts').update({title,body,therapist_id:therapist}).eq('id',id).eq('status','draft').eq('media_items',JSON.stringify(post.media_items)).select('id').throwOnError();
    if(!saved?.length)throw new Error('This draft was already submitted.');
   } else await db.from('channel_posts').insert({id,actor:user.id,title,body,therapist_id:therapist}).throwOnError();
   return Response.json({id,title,body,actions:postActions(therapist,process.env.TELEGRAM_DISCUSSION_URL)},{headers:{'Cache-Control':'no-store'}});
  }
  if(input.action!=='publish')throw new Error('Choose preview or publish.');
  const channel=await announcementChannel();
  const {data:post}=await db.from('channel_posts').select('*').eq('id',input.id).eq('actor',user.id).single();
  if(!post || !post.title || !post.body)throw new Error('Draft not found. Save your preview first.');
  if(post.status==='published')return Response.json({ok:true,messageId:post.telegram_message_id});
  await requireDirectMiniApp();
  const items=attachments(post);
  checkCaption(items,post.title,post.body);
  const media=await Promise.all(items.map(item=>verifiedMedia(db,item)));
  const {method,payload}=telegramChannelPost(channel,media,post.title,post.body,post.therapist_id,miniLink,undefined,process.env.TELEGRAM_DISCUSSION_URL);
  const claimPost=db.from('channel_posts').update({status:'publishing'}).eq('id',post.id).eq('status','draft')
   .eq('title',post.title).eq('body',post.body).eq('media_items',JSON.stringify(post.media_items));
  const {data:claim}=await (post.therapist_id===null?claimPost.is('therapist_id',null):claimPost.eq('therapist_id',post.therapist_id)).select('id');
  if(!claim?.length)throw new Error('This post was already submitted. Check the channel before publishing again.');
  let messageId:number;
  let sentChannel=channel;
  try {
   const result=await telegram(method,payload);
   messageId=result?.message_id;
   if(result?.chat?.id)sentChannel=String(result.chat.id);
   if(!Number.isSafeInteger(messageId))throw new Error('Telegram response did not include a message ID.');
  }
  catch(error) {
   // Explicit API rejection is safe to retry. A timed-out delivery may already exist.
   if(error instanceof TelegramRejectedError)await db.from('channel_posts').update({status:'draft'}).eq('id',post.id).eq('status','publishing');
   throw error instanceof TelegramRejectedError?new Error('Telegram rejected this post. Check the attachment and channel permission, then try again.'):new Error('Telegram did not confirm delivery. Check the channel before creating another post.');
  }
  await db.from('channel_posts').update({status:'published',telegram_message_id:messageId,telegram_chat_id:sentChannel}).eq('id',post.id).throwOnError();
  return Response.json({ok:true,messageId});
 }catch(error){return apiError(error);}
}
