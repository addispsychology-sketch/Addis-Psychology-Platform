'use client';
import { useParams } from 'next/navigation';
import { Page } from '@/components/Shell';
import AssessmentRunner from '@/components/AssessmentRunner';
export default function Assessment(){const {id}=useParams<{id:string}>();return <Page><AssessmentRunner id={id}/></Page>;}
