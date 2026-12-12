'use client';
import {useCallback,useSyncExternalStore} from 'react';
export function useNarrowScreen(width=768){
 const query='(max-width: '+width+'px)';
 const subscribe=useCallback((change:()=>void)=>{const media=window.matchMedia(query);media.addEventListener('change',change);return()=>media.removeEventListener('change',change);},[query]);
 const snapshot=useCallback(()=>window.matchMedia(query).matches,[query]);
 return useSyncExternalStore(subscribe,snapshot,()=>true);
}
