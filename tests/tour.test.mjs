import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const source=readFileSync(new URL('../lib/tour-layout.ts',import.meta.url),'utf8');
const {placeTour,overlapArea,pointOnTarget,pointingHand}=await import('data:text/javascript,'+encodeURIComponent(stripTypeScriptTypes(source)));

test('mobile tour avoids both a central control and a bottom composer without covering the dock',()=>{
 const viewport={width:390,height:844},size={width:380,height:220};
 for(const target of [{left:18,top:270,width:354,height:80},{left:12,top:680,width:366,height:60}]){
  const scene=placeTour(viewport,size,target,110);
  assert.equal(overlapArea(scene,target),0);
  assert.ok(scene.left>=0&&scene.left+scene.width<=viewport.width);
  assert.ok(scene.top>=76&&scene.top+scene.height<=viewport.height-110);
 }
});
test('desktop tour chooses a clear side when a feature occupies one bottom corner',()=>{
 const target={left:800,top:450,width:600,height:350};
 const scene=placeTour({width:1440,height:1000},{width:380,height:230},target,24);
 assert.equal(overlapArea(scene,target),0);
 assert.equal(scene.left,12);
});
test('pointing direction and target marker follow the real feature edge in every quadrant',()=>{
 const box={left:100,top:100,width:80,height:50};
 for(const point of [{x:0,y:0},{x:300,y:0},{x:300,y:300},{x:0,y:300}]){
  const end=pointOnTarget(box,point);
  assert.ok(end.x>=box.left&&end.x<=box.left+box.width);
  assert.ok(end.y>=box.top&&end.y<=box.top+box.height);
  const hand=pointingHand({x:end.x-point.x,y:end.y-point.y});
  assert.ok(Number.isFinite(hand.x)&&Number.isFinite(hand.y));
  assert.ok(Math.abs(Math.hypot(hand.dx,hand.dy)-1)<1e-9);
  assert.equal(Math.sign(hand.dx),Math.sign(end.x-point.x));
  assert.equal(Math.sign(hand.dy),Math.sign(end.y-point.y));
 }
});
test('tiny screens and missing targets produce finite, bounded placement',()=>{
 const scene=placeTour({width:320,height:480},{width:380,height:240},null,100);
 assert.ok(scene.left>=0&&scene.top>=0);
 assert.ok(scene.left+scene.width<=320&&scene.top+scene.height<=480);
 assert.ok(Number.isFinite(pointingHand({x:0,y:0}).x));
});
