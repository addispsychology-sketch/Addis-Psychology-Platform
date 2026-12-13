export function escapeTelegram(value:string) {return value.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]!));}
export function postText(title:string,body:string) {
 return `<b>ADDIS PSYCHOLOGY</b>\n<i>ድጋፍ። በእርስዎ ምርጫ።</i>\n\n<b>${escapeTelegram(title)}</b>\n\n${escapeTelegram(body)}\n\n<i>Professional support. Space to be heard.</i>`;
}
export function postCaptionLength(title:string,body:string) {
 return `ADDIS PSYCHOLOGY\nድጋፍ። በእርስዎ ምርጫ።\n\n${title}\n\n${body}\n\nProfessional support. Space to be heard.`.length;
}
export function postActions(therapistId?:number|null) {
 return therapistId ? [
  [{text:'💬 Text therapist',path:`/chat?therapist=${therapistId}`},{text:'🎙 Voice conversation',path:`/chat?therapist=${therapistId}`}],
  [{text:'📅 Book a session',path:`/schedule/${therapistId}`}]
 ] : [[{text:'Open Addis Platform',path:'/'}],[{text:'Find your psychologist',path:'/therapists'}]];
}

export const CHANNEL_ALBUM_MAX = 10;
export function telegramChannelPost(
 channel:string, media:{type:'photo'|'video';url:string}[],
 title:string, body:string, therapistId:number|null, link:(path:string)=>string
) {
 const base={
  chat_id:channel,
  reply_markup:{inline_keyboard:postActions(therapistId).map(row=>row.map(button=>({text:button.text,url:link(button.path)})))},
 };
 const caption=postText(title,body);
 if(media.length>1) {
  if(media.length>CHANNEL_ALBUM_MAX||media.some(item=>item.type!=='photo'))throw new Error('Choose up to 10 photos for one post.');
  const photos=media.map(item=>`<img src="${escapeTelegram(item.url).replace(/"/g,'&quot;')}"/>`).join('');
  const html=`<tg-collage>${photos}<figcaption>${caption.replace(/\r?\n/g,'<br>')}</figcaption></tg-collage>`;
  return {method:'sendRichMessage',payload:{...base,rich_message:{html,skip_entity_detection:true}}};
 }
 const single=media[0];
 if(single?.type==='photo')return {method:'sendPhoto',payload:{...base,parse_mode:'HTML',photo:single.url,caption}};
 if(single?.type==='video')return {method:'sendVideo',payload:{...base,parse_mode:'HTML',video:single.url,caption,supports_streaming:true}};
 return {method:'sendMessage',payload:{...base,parse_mode:'HTML',text:caption}};
}
