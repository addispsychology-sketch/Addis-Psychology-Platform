import { MAX_PROOF_BYTES, receiptType } from './payment-proof';
export async function preparePaymentProof(file:File):Promise<{file:File;resized:boolean}>{
 if(!file.size)throw new Error('This file is empty. Please choose your saved receipt again.');
 if(file.size>20*1024*1024)throw new Error('Please choose a receipt photo under 20 MB, or a PDF under 3 MB.');
 // Mobile file pickers sometimes omit or mislabel MIME types. Inspect the bytes.
 const type=receiptType(new Uint8Array(await file.slice(0,16).arrayBuffer()));
 if(type==='application/pdf'&&file.size>MAX_PROOF_BYTES)throw new Error('This PDF is over 3 MB. Please save a smaller PDF or attach a screenshot.');
 if(file.size<=MAX_PROOF_BYTES)return {file:new File([file],file.name,{type,lastModified:file.lastModified}),resized:false};
 const url=URL.createObjectURL(file),image=new Image();
 try{
  await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error('Could not open this photo. Please attach a screenshot or PDF instead.'));image.src=url;});
  if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>48000000)throw new Error('Please attach a smaller screenshot of the receipt.');
  let scale=Math.min(1,3200/Math.max(image.naturalWidth,image.naturalHeight));
  for(const quality of [.9,.82,.74]){
   const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
   const context=canvas.getContext('2d');if(!context)throw new Error('Please choose a screenshot under 3 MB or a PDF receipt.');
   context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);
   const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
   if(blob&&blob.size<=MAX_PROOF_BYTES)return {file:new File([blob],file.name.replace(/\.[^.]+$/,'')+'.jpg',{type:'image/jpeg',lastModified:file.lastModified}),resized:true};
   scale*=.85;
  }
  throw new Error('This photo is still too large. Please attach a cropped screenshot or a PDF under 3 MB.');
 }finally{URL.revokeObjectURL(url);}
}
