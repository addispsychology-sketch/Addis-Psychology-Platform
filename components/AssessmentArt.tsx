import {Brain,Heart,Leaf,Moon,ShieldCheck,Sun,Users,Waves,Wine,Focus,Orbit} from 'lucide-react';
export function AssessmentSymbol({category}:{category:string}){
 const Icon=category.includes('Mood')?Heart:category.includes('Anxiety')?Waves:category.includes('Attention')?Focus:category.includes('Trauma')?ShieldCheck:category.includes('Stress')?Leaf:category.includes('Sleep')?Moon:category.includes('Well')?Sun:category.includes('Relationships')?Users:category.includes('Alcohol')?Wine:category.includes('Emotional')?Orbit:Brain;
 return <span className="assessment-symbol"><svg className="assessment-symbol-orbit" viewBox="0 0 80 80" aria-hidden="true"><ellipse cx="40" cy="40" rx="35" ry="25" transform="rotate(-35 40 40)"/><circle cx="68" cy="20" r="4"/></svg><Icon size={29} strokeWidth={1.5}/></span>;
}
