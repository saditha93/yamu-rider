type Point={latitude:number;longitude:number};
type Fix=Point & {capturedAt:string};
export type Window={id:string;anchor:Point;start:number;last:number;dismissed:boolean};
function valid(p:Point){
 return Math.abs(p.latitude)<=90 && Math.abs(p.longitude)<=180;
}
function distance(a:Point,b:Point){
 const rad=Math.PI/180;
 return 6371000*rad*Math.hypot(a.latitude-b.latitude,(a.longitude-b.longitude)*Math.cos(a.latitude*rad));
}

// A missing signal isn't evidence that a vehicle stopped.
export function observe(previous:Window|undefined,id:string,fix:Fix|undefined,planned:Point[],now:number):Window|undefined{
 if(!fix||!valid(fix))return;
 const at=Date.parse(fix.capturedAt);
 if(!Number.isFinite(at)||at<now-30000||at>now+5000)return;
 if(planned.some(p=>valid(p)&&distance(fix,p)<100))return;
 if(!previous||previous.id!==id||at-previous.last>45000||distance(previous.anchor,fix)>50)
   return {id,anchor:fix,start:at,last:at,dismissed:false};
 if(at<previous.last)return;
 return {...previous,last:at};
}
export function due(state:Window|undefined,minutes:number){
 return !!state&&!state.dismissed&&state.last-state.start>=minutes*60000;
}
