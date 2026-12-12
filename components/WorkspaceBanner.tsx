import Image from 'next/image';
import type {ReactNode} from 'react';
export default function WorkspaceBanner({label,title,description,children}:{label:string;title:string;description:string;children?:ReactNode}){return <header className="workspace-banner"><div><span className="eyebrow">{label}</span><h1>{title}</h1><p>{description}</p>{children&&<div className="workspace-shortcuts">{children}</div>}</div><div className="workspace-emblem"><Image src="/addis-mark.png" width={100} height={100} alt="Addis Psychology" unoptimized/><span>A LITTLE ROOM TO GROW</span></div></header>;}
