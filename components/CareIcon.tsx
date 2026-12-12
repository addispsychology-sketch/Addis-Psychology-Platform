export function CareIcon({kind}:{kind:'discover'|'packages'|'chat'|'wallet'|'bookings'|'assessments'}) {
  const paths = {
    assessments:<><path d="M7 4H4v18h16V4h-3M8 2h8v5H8z"/><path d="m8 14 3 3 5-6"/></>,
    discover:<><path d="M12 21s-8-4.5-8-11a8 8 0 0 1 16 0c0 6.5-8 11-8 11Z"/><path d="m12 6 1.6 3.4L17 11l-3.4 1.6L12 16l-1.6-3.4L7 11l3.4-1.6Z"/></>,
    packages:<><path d="m12 2 9 5-9 5-9-5 9-5Zm-9 10 9 5 9-5M3 17l9 5 9-5"/><path d="m12 5 .7 1.3L14 7l-1.3.7L12 9l-.7-1.3L10 7l1.3-.7Z" fill="currentColor" stroke="none"/></>,
    chat:<><path d="M20.5 11c0 5-3.8 8.5-8.5 8.5H4l1.5-4C.5 8 7 2 12 2s8.5 4 8.5 9Z"/><path d="M8 10c2 2.5 6 2.5 8 0"/><path d="m19 2 .5-1m2 5 1-.5"/></>,
    wallet:<><path d="M4 7V5l13-3v5M4 7h16v14H4z"/><path d="M20 11h-6v6h6M16.5 14h.1"/></>,
    bookings:<><path d="M4 5h16v16H4zM4 9h16M8 2v5m8-5v5"/><path d="m8 15 3 3 5-5"/></>,
  };
  return <svg className={`care-nav-icon icon-${kind}`} width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[kind]}</svg>;
}
