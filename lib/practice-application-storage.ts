import 'server-only';
import sharp from 'sharp';
import type { SupabaseClient } from '@supabase/supabase-js';
import { proofType } from './payment-proof';
import { storeProfilePhoto } from './profile-photo';
import {
  PRACTICE_FILE_BUCKET, practiceFileLabels, practiceFileSpec,
  type PracticeFileKind, type PracticeFileRecord,
} from './practice-application';

export async function verifyPracticeFile(db: SupabaseClient, owner: string, batch: string, kind: PracticeFileKind, input: unknown): Promise<PracticeFileRecord> {
  const label = practiceFileLabels[kind];
  if (!input || typeof input !== 'object' || !('path' in input) || typeof input.path !== 'string' ||
      !('name' in input) || typeof input.name !== 'string') {
    throw new Error(`Upload your ${label.toLowerCase()}.`);
  }
  const path = input.path;
  if (!['pdf', 'jpg', 'png', 'webp'].some(ext => path === `${owner}/${batch}/${kind}.${ext}`)) {
    throw new Error(`Reattach your ${label.toLowerCase()}.`);
  }
  const bucket = db.storage.from(PRACTICE_FILE_BUCKET);
  const { data: info, error } = await bucket.info(path);
  if (error || !info) throw new Error(`${label} upload did not finish. Reattach the file.`);
  const spec = practiceFileSpec(kind, {size: Number(info.size),type: info.contentType || '',name: input.name});
  if (!path.endsWith('.' + spec.extension)) throw new Error(`${label} has an invalid file type.`);

  if (kind === 'photo') {
    await readPortrait(db, path);
  } else {
    const { data, error } = await bucket.createSignedUrl(path, 120);
    if (error || !data) throw new Error(`Could not read your ${label.toLowerCase()}.`);
    const response = await fetch(data.signedUrl, {headers: {Range:'bytes=0-511'},signal:AbortSignal.timeout(10000)});
    const reader = response.body?.getReader();
    if (!response.ok || !reader) throw new Error(`Could not read your ${label.toLowerCase()}.`);
    const {value} = await reader.read();
    await reader.cancel();
    const prefix = value?.slice(0,512);
    const matches = prefix && (spec.contentType === 'application/pdf'
      ? new TextDecoder().decode(prefix.slice(0,5)) === '%PDF-'
      : imageType(prefix) === spec.contentType);
    if (!matches) throw new Error(`${label} contents do not match the selected file type.`);
  }
  return {path,name:spec.name,contentType:spec.contentType,size:spec.size};
}

async function readPortrait(db: SupabaseClient, path: string) {
  const {data,error} = await db.storage.from(PRACTICE_FILE_BUCKET).download(path);
  if (error || !data) throw new Error('Could not read your profile photo.');
  const bytes = Buffer.from(await data.arrayBuffer());
  if (!imageType(bytes)) throw new Error('Choose a valid JPG, PNG or WebP profile photo.');
  const image=sharp(bytes,{limitInputPixels: 30_000_000});
  const {width,height,pages}=await image.metadata().catch(()=>{throw new Error('Could not read the profile photo. Choose a clear JPG or PNG image.');});
  if (pages && pages > 1) throw new Error('Choose a still profile photo.');
  if (!width || !height || width * height > 30_000_000) throw new Error('This profile photo is too large to process. Choose another image under 5 MB.');
  return image.rotate().resize(600,600,{fit:'cover',position:'attention'}).jpeg({quality:90}).toBuffer()
    .catch(()=>{throw new Error('Could not process the profile photo. Please use a different image.');});
}

function imageType(bytes: Uint8Array) {
  try { return proofType(bytes); } catch { return ''; }
}

export async function publishPracticePortrait(db: SupabaseClient, owner: string, photo: PracticeFileRecord) {
  if (!photo.path.startsWith(owner+'/')) throw new Error('The application photo could not be verified.');
  return storeProfilePhoto(owner, await readPortrait(db, photo.path));
}
