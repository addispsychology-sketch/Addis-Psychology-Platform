export function escapeTelegram(value:string) {return value.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]!));}
const branding='ADDIS PSYCHOLOGY\nድጋፍ። በእርስዎ ምርጫ።';
const footer='Professional support. Space to be heard.';
export type CaptionStyle={showBranding:boolean;boldBody:boolean};
const defaultStyle:CaptionStyle={showBranding:true,boldBody:false};

export function postText(title:string,body:string,style=defaultStyle) {
 const heading=style.showBranding?'<b>ADDIS PSYCHOLOGY</b>\n<i>ድጋፍ። በእርስዎ ምርጫ።</i>\n\n':'';
 const message=style.boldBody?`<b>${escapeTelegram(body)}</b>`:escapeTelegram(body);
 const ending=style.boldBody?`<b>${footer}</b>`:`<i>${footer}</i>`;
 return `${heading}<b>${escapeTelegram(title)}</b>\n\n${message}\n\n${ending}`;
}
export function postCaptionLength(title:string,body:string,style=defaultStyle) {
 return (style.showBranding?`${branding}\n\n`:'').length+`${title}\n\n${body}\n\n${footer}`.length;
}
type PostAction = { text:string; path:string } | { text:string; url:string };

export function telegramDiscussionUrl(value?: string) {
 const link=value?.trim();
 return link && /^https:\/\/t\.me\/(?:\+[A-Za-z0-9_-]+|joinchat\/[A-Za-z0-9_-]+|[A-Za-z][A-Za-z0-9_]{3,31})\/?$/.test(link) ? link : null;
}

export function postActions(therapistId?:number|null, discussionUrl?:string|null): PostAction[][] {
 const rows:PostAction[][] = therapistId ? [
  [{text:'💬 Text therapist',path:`/chat?therapist=${therapistId}`},{text:'🎙 Voice conversation',path:`/chat?therapist=${therapistId}`}],
  [{text:'📅 Book a session',path:`/schedule/${therapistId}`}]
 ] : [[{text:'Open Addis Platform',path:'/'},{text:'Find your psychologist',path:'/therapists'}]];
 const groupLink=telegramDiscussionUrl(discussionUrl??undefined);
 if(groupLink)rows.push([{text:'Discussion',url:groupLink}]);
 return rows;
}

export function postKeyboard(therapistId:number|null|undefined,link:(path:string)=>string,discussionUrl?:string|null) {
 return postActions(therapistId,discussionUrl).map(row=>row.map(button=>
  ({text:button.text,url:'url' in button?button.url:link(button.path)})));
}

export const CHANNEL_ALBUM_MAX = 10;
export function telegramChannelPost(
 channel:string, media:{type:'photo'|'video';url:string}[],
 title:string, body:string, therapistId:number|null, link:(path:string)=>string, style=defaultStyle, discussionUrl?:string|null
) {
 const base={
  chat_id:channel,
  reply_markup:{inline_keyboard:postKeyboard(therapistId,link,discussionUrl)},
 };
 const caption=postText(title,body,style);
 if(media.length>1) {
  if(media.length>CHANNEL_ALBUM_MAX||media.some(item=>item.type!=='photo'))throw new Error('Choose up to 10 photos for one post.');
  const photos=media.map(item=>`<img src="${escapeTelegram(item.url).replace(/"/g,'&quot;')}"/>`).join('');
  const html=`<tg-collage>${photos}</tg-collage><p>${caption.replace(/\r?\n/g,'<br>')}</p>`;
  return {method:'sendRichMessage',payload:{...base,rich_message:{html,skip_entity_detection:true}}};
 }
 const single=media[0];
 if(single?.type==='photo')return {method:'sendPhoto',payload:{...base,parse_mode:'HTML',photo:single.url,caption}};
 if(single?.type==='video')return {method:'sendVideo',payload:{...base,parse_mode:'HTML',video:single.url,caption,supports_streaming:true}};
 return {method:'sendMessage',payload:{...base,parse_mode:'HTML',text:caption}};
}

export function telegramChannelEdit(
 messageId:number, channel:string, media:{type:'photo'|'video';url:string}[],
 title:string, body:string, therapistId:number|null, link:(path:string)=>string, style:CaptionStyle, discussionUrl?:string|null
) {
 const post=telegramChannelPost(channel,media,title,body,therapistId,link,style,discussionUrl);
 const {reply_markup}=post.payload;
 const base={chat_id:channel,message_id:messageId,reply_markup};
 if('rich_message' in post.payload) {
  return {method:'editMessageText',payload:{...base,rich_message:post.payload.rich_message}};
 }
 if('caption' in post.payload) {
  return {method:'editMessageCaption',payload:{...base,caption:post.payload.caption,parse_mode:'HTML'}};
 }
 return {method:'editMessageText',payload:{...base,text:post.payload.text,parse_mode:'HTML'}};
}
