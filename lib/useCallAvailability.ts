'use client';
import {useEffect,useState} from 'react';
// Shared by package cards and checkout; never mint TURN credentials to check availability.
let snapshot:{available:boolean;at:number}|null=null;
let pending:Promise<boolean>|null=null;
export function useCallAvailability(){
 const [available,setAvailable]=useState<boolean|null>(null);
 useEffect(()=>{
  let alive=true;
  if(!pending){pending=snapshot&&Date.now()-snapshot.at<60000?Promise.resolve(snapshot.available):fetch('/api/calls/config',{cache:'no-store'}).then(r=>r.ok?r.json():{available:false}).then(value=>{snapshot={available:value.available===true,at:Date.now()};return snapshot.available;}).catch(()=>false);void pending.finally(()=>{pending=null;});}
  void pending.then(value=>{if(alive)setAvailable(value);});
  return()=>{alive=false;};
 },[]);
 return available;
}
