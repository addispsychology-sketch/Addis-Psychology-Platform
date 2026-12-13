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
const albumSeparator = ' · ';
export function albumCaptionLength(title:string,body:string,therapistId?:number|null) {
 return postCaptionLength(title,body)+2+postActions(therapistId).flat().map(button=>button.text).join(albumSeparator).length;
}
export function telegramPhotoAlbum(
 photos: string[], title:string, body:string, therapistId:number|null, link:(path:string)=>string
) {
 if(photos.length<2||photos.length>CHANNEL_ALBUM_MAX)throw new Error('A Telegram album needs between 2 and 10 photos.');
 const links=postActions(therapistId).flat().map(button=>{
  const url=escapeTelegram(link(button.path)).replace(/"/g,'&quot;');
  return `<a href="${url}">${escapeTelegram(button.text)}</a>`;
 });
 const caption=postText(title,body)+'\n\n'+links.join(albumSeparator);
 return photos.map((media,index)=>({type:'photo',media,...(index===0?{caption,parse_mode:'HTML'}:{})}));
}
