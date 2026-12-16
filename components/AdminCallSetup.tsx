'use client';
import {useEffect,useState} from 'react';
import {Headphones,CheckCircle2} from 'lucide-react';
import {testCallRelay} from '@/lib/test-call-relay';
export default function AdminCallSetup({request}:{request:(init:RequestInit,path:string)=>Promise<Response>}){
 const [status,setStatus]=useState<{provider:string|null;enabled:boolean}|null>(null),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[tested,setTested]=useState(false);
 useEffect(()=>{let alive=true;void request({},'/api/admin/calls').then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error);if(alive)setStatus(data);}).catch(()=>{if(alive)setNotice('Could not check live audio setup.');});return()=>{alive=false;};},[request]);
 return <section className="admin-section admin-call-setup"><header className="admin-section-header"><h2><Headphones size={22}/> Live audio network</h2></header><p>{status?.enabled?'Live-call packages are enabled.':'Call purchases are paused until the relay is connected and tested.'}</p>
  {status&&!status.provider&&<p>Add <code>TURNIX_API_TOKEN</code> as a private Production environment variable in Vercel. Turnix offers a no-card free plan. After a successful relay test, enable <code>LIVE_AUDIO_ENABLED=true</code> and redeploy. Never use a NEXT_PUBLIC prefix for the token.</p>}
  {status?.provider&&<p>Relay provider: <strong>{status.provider}</strong>. This check sends a small test signal through the relay and does not access your microphone or any client conversation.</p>}
  <button type="button" className="outline" disabled={busy||!status?.provider} onClick={async()=>{setBusy(true);setTested(false);setNotice('Checking a real connection through the relay…');try{const response=await request({method:'POST'},'/api/admin/calls');const data=await response.json();if(!response.ok)throw new Error(data.error);await testCallRelay(data.iceServers);setTested(true);setNotice('Relay connected successfully on this network. Test a second device on mobile data before opening call purchases.');}catch(error){setNotice(error instanceof Error?error.message:'The relay test did not pass.');}finally{setBusy(false);}}}>{tested?<CheckCircle2 size={16}/>:<Headphones size={16}/>} {busy?'Testing connection…':'Test audio relay'}</button>
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
