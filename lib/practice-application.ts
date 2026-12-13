export const PRACTICE_FILE_BUCKET = 'practice-application-files';
export const PRACTICE_FILE_LIMIT = 5_000_000;
export const PRACTICE_AGREEMENT_VERSION = '2026-12-13';
export const APPOINTMENT_FEE_PERCENT = 50;
export const practiceFileKinds = ['photo', 'education', 'cv'] as const;
export type PracticeFileKind = typeof practiceFileKinds[number];
export type PracticeFiles = Record<PracticeFileKind, File>;
export type PracticeFileRecord = {path: string;name: string;contentType: string;size: number};

export const practiceFileLabels: Record<PracticeFileKind, string> = {
  photo: 'Profile photo',
  education: 'Educational credential',
  cv: 'CV',
};

const extensions: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function practiceFileSpec(kind: PracticeFileKind, file: {size: number;type: string;name: string}) {
  const extension = Object.hasOwn(extensions, file.type) ? extensions[file.type] : '';
  const label = practiceFileLabels[kind];
  if (!extension || (kind === 'photo' && extension === 'pdf')) {
    throw new Error(kind === 'photo' ? 'Choose a JPG, PNG or WebP profile photo.' : `${label} must be a PDF, JPG, PNG or WebP file.`);
  }
  if (!Number.isSafeInteger(file.size) || file.size <= 0 || file.size >= PRACTICE_FILE_LIMIT) {
    throw new Error(`${label} must be smaller than 5 MB.`);
  }
  const name = file.name.split(/[/\\]/).at(-1)?.trim().slice(0, 120).replace(/[\u0000-\u001f\u007f]/g, '') || `${kind}.${extension}`;
  return {name, extension, contentType: file.type, size: file.size};
}

export function checkPracticePortrait(width: number, height: number) {
  if (width !== height || width < 600) {
    throw new Error('Use a square profile photo that is at least 600 × 600 pixels.');
  }
}
