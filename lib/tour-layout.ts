export type TourRect = {left:number;top:number;width:number;height:number};
export function overlapArea(a:TourRect,b:TourRect) {
  return Math.max(0,Math.min(a.left+a.width,b.left+b.width)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.top+a.height,b.top+b.height)-Math.max(a.top,b.top));
}
export function placeTour(viewport:{width:number;height:number},size:{width:number;height:number},target:TourRect|null,bottomInset:number) {
  const margin=12,top=76;
  const width=Math.min(size.width,viewport.width-2*margin),height=Math.min(size.height,viewport.height-top-bottomInset-12);
  const bottom=Math.max(top,viewport.height-bottomInset-height);
  const right=Math.max(margin,viewport.width-width-margin);
  const candidates=[{left:margin,top:bottom},{left:right,top:bottom},{left:margin,top},{left:right,top},
    {left:margin,top:Math.max(top,(viewport.height-height)/2)},{left:right,top:Math.max(top,(viewport.height-height)/2)}];
  if(!target)return {...candidates[1],width,height};
  const padded={left:target.left-14,top:target.top-14,width:target.width+28,height:target.height+28};
  const scored=candidates.map((candidate,index)=>({...candidate,width,height,score:overlapArea({...candidate,width,height},padded)*100+index}));
  scored.sort((a,b)=>a.score-b.score);
  const {left,top:chosenTop}=scored[0];
  return {left,top:chosenTop,width,height};
}
export function pointOnTarget(target:TourRect,from:{x:number;y:number}) {
  // Land on the nearest edge, leaving the feature's label unobstructed.
  return {x:Math.max(target.left,Math.min(from.x,target.left+target.width)),y:Math.max(target.top,Math.min(from.y,target.top+target.height))};
}
export function pointingHand(aim:{x:number;y:number}) {
  const length=Math.hypot(aim.x,aim.y)||1;
  const dx=aim.x/length,dy=aim.y/length;
  // Keep raised pointing hands outside the face, whichever side the feature is on.
  const shoulder=dx<0?58:122;
  return {x:Math.max(8,Math.min(172,shoulder+dx*70)),y:113+dy*70,dx,dy};
}
