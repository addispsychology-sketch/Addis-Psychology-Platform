'use client';

import { useEffect, useRef, useState } from 'react';
import { practiceFileKinds, practiceFileLabels, practiceFileSpec, type PracticeFileKind, type PracticeFiles } from '@/lib/practice-application';

type SelectedFiles = Partial<PracticeFiles>;

export default function PracticeApplicationFiles({ files, onChange, onPhotoPreview, kinds = practiceFileKinds }: { files: SelectedFiles; onChange: (kind: PracticeFileKind, file: File | undefined) => void; onPhotoPreview?: (url: string) => void; kinds?: readonly PracticeFileKind[] }) {
  const [previews, setPreviews] = useState<Partial<Record<PracticeFileKind, string>>>({});
  const [errors, setErrors] = useState<Partial<Record<PracticeFileKind, string>>>({});
  const previewsRef = useRef(previews);
  previewsRef.current = previews;
  useEffect(() => () => Object.values(previewsRef.current).forEach(url => url && URL.revokeObjectURL(url)), []);

  async function select(kind: PracticeFileKind, file?: File) {
    if (!file) return;
    try {
      practiceFileSpec(kind, file);
      let preview = '';
      if (kind === 'photo') {
        const bitmap = await createImageBitmap(file);
        try {
          if (bitmap.width * bitmap.height > 30_000_000) throw new Error('This image is too large to process. Choose another photo under 5 MB.');
        } finally { bitmap.close(); }
        preview = URL.createObjectURL(file);
      }
      const old = previewsRef.current[kind];
      if (old) URL.revokeObjectURL(old);
      setErrors(current => ({ ...current, [kind]: '' }));
      setPreviews(current => ({ ...current, [kind]: preview }));
      if (kind === 'photo') onPhotoPreview?.(preview);
      onChange(kind, file);
    } catch (error) {
      onChange(kind, undefined);
      if (kind === 'photo') onPhotoPreview?.('');
      setErrors(current => ({ ...current, [kind]: error instanceof Error ? error.message : 'This file could not be used.' }));
    }
  }

  return <div className="practice-files-grid">
    {kinds.map(kind => <label className="practice-file-card" key={kind}>
      <span className="practice-file-heading"><strong>{practiceFileLabels[kind]}</strong><span className="practice-file-required">Required</span></span>
      {kind === 'photo' && previews[kind] ? <img className="practice-file-preview" src={previews[kind]} alt="Selected profile photo preview" /> : <span className="practice-file-mark" aria-hidden="true">{kind === 'photo' ? '◎' : kind === 'education' ? '▤' : '▧'}</span>}
      <span className="practice-file-name">{files[kind]?.name || (kind === 'photo' ? 'Choose your professional headshot' : kind === 'education' ? 'Upload your degree or education certificate' : 'Upload your curriculum vitae')}</span>
      <span className="practice-file-help">{kind === 'photo' ? 'Any dimensions · JPG, PNG or WebP · under 5 MB' : 'PDF, JPG, PNG or WebP · under 5 MB'}</span>
      {kind === 'photo' && <span className="practice-file-help">Choose a recent, clear, professional photo with your face easy to recognize. Any photo shape or size is accepted.</span>}
      <input aria-label={`${practiceFileLabels[kind]} (required)`} type="file" required accept={kind === 'photo' ? 'image/jpeg,image/png,image/webp' : 'application/pdf,image/jpeg,image/png,image/webp'} onChange={event => void select(kind, event.currentTarget.files?.[0])} />
      {errors[kind] && <span className="practice-file-error" role="alert">{errors[kind]}</span>}
    </label>)}
  </div>;
}
