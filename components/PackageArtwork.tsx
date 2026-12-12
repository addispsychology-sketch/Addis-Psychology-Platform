export default function PackageArtwork({kind}:{kind:'text'|'voice'|'combined'|'comprehensive'}) {
  return <svg className={'package-artwork art-'+kind} viewBox="0 0 80 80" width="64" height="64" fill="none" aria-hidden="true">
    <circle cx="40" cy="40" r="32" stroke="currentColor" opacity=".2"/>
    <ellipse cx="40" cy="40" rx="38" ry="17" transform="rotate(-35 40 40)" stroke="currentColor" opacity=".35"/>
    {kind==='text'?<><path d="M20 25h37v25H36L23 59v-9h-3z" fill="#00ebd7"/><path d="M28 33h21m-21 8h13" stroke="#24424a" strokeWidth="3" strokeLinecap="round"/><path d="m56 17 2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#a9fb60"/></>:kind==='voice'?<><rect x="33" y="17" width="15" height="30" rx="7.5" fill="#a9fb60"/><path d="M25 36v5a15 15 0 0 0 30 0v-5M40 56v8m-8 0h16" stroke="#00ebd7" strokeWidth="3" strokeLinecap="round"/><path d="M18 31v12m44-12v12" stroke="#a9fb60" strokeWidth="3" strokeLinecap="round"/></>:kind==='combined'?<><path d="M14 23h33v25H30l-11 8v-8h-5z" fill="#00ebd7"/><rect x="43" y="33" width="12" height="23" rx="6" fill="#a9fb60"/><path d="M38 47v3a11 11 0 0 0 22 0v-3m-11 14v5m-6 0h12M22 32h17m-17 8h10" stroke="#a9fb60" strokeWidth="2.7" strokeLinecap="round"/></>:<><path d="M16 33c12-20 25-15 25-3 0-12 13-17 25 3 0 12-25 29-25 29S16 45 16 33Z" fill="#a9fb60"/><path d="m39 18 2-10 3 10 10 2-10 3-3 10-2-10-10-3z" fill="#00ebd7"/><path d="M29 39h24m-18 8h12" stroke="#24424a" strokeWidth="3" strokeLinecap="round"/></>}
    <circle cx="65" cy="57" r="3" fill="#00ebd7"/><circle cx="15" cy="13" r="2" fill="#a9fb60"/>
  </svg>;
}
