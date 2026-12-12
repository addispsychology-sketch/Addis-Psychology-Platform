import {Page} from '@/components/Shell';
import Link from 'next/link';
import {AssessmentChatDemo} from '@/components/AssessmentPreview';
export default async function DemoChat({searchParams}:{searchParams:Promise<{completed?:string}>}){const {completed}=await searchParams;return <Page><div className="assessment-page"><Link className="assessment-back" href="/assessments">← Assessment library</Link><header className="assessment-intro"><span className="eyebrow">SEE BOTH SIDES / LOCAL PREVIEW</span><h1>A check-in,<br/>inside the conversation.</h1><p>Choose a questionnaire as the therapist, send the card, then open it as the client. This demo does not contact a real therapist.</p></header><AssessmentChatDemo completedSlug={completed}/></div></Page>;}
