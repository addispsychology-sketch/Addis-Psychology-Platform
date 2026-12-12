import {headers} from 'next/headers';
import {notFound} from 'next/navigation';
import {Page} from '@/components/Shell';
import {previewInstruments} from '@/lib/assessment-preview-data';
import {AssessmentPreviewScreen} from '@/components/AssessmentPreview';
export default async function Preview({params,searchParams}:{params:Promise<{slug:string}>;searchParams:Promise<{from?:string}>}){
 const host=(await headers()).get('host')||'';
 if(process.env.NODE_ENV==='production'||!/^localhost(?::\d+)?$|^127\.0\.0\.1(?::\d+)?$|^\[::1\](?::\d+)?$/.test(host))notFound();
 const {slug}=await params,query=await searchParams,instrument=previewInstruments.find(i=>i.slug===slug);
 if(!instrument)notFound();
 return <Page wide><AssessmentPreviewScreen instrument={instrument} fromChat={query.from==='chat'}/></Page>;
}
