type Reading={timestamp:number;coords:{latitude:number;longitude:number;accuracy:number|null}};
export type FreshPoint={latitude:number;longitude:number;capturedAt:number};

export function asPoint(reading:Reading|null,now=Date.now()):FreshPoint|undefined{
  if(!reading)return;
  const {latitude,longitude,accuracy}=reading.coords;
  const capturedAt=Math.round(reading.timestamp);
  if(!Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude)>180)return;
  if(accuracy==null||!Number.isFinite(accuracy)||accuracy<0||accuracy>100)return;
  if(!Number.isFinite(capturedAt)||now-capturedAt>25000||capturedAt-now>5000)return;
  return {latitude,longitude,capturedAt};
}

// One deadline covers permission, cache and GPS. A failed source must not
// cancel another source that can still produce a usable reading.
export function firstFix(permission:()=>Promise<boolean>,sources:(()=>Promise<Reading|null>)[],budget:number){
  return new Promise<FreshPoint|undefined>(resolve=>{
    let settled=false;
    const timer=setTimeout(()=>finish(),budget);
    function finish(value?:FreshPoint){
      if(settled)return;
      settled=true;
      clearTimeout(timer);
      resolve(value);
    }
    void Promise.resolve().then(permission).then(granted=>{
      if(settled||!granted||!sources.length)return finish();
      let pending=sources.length;
      for(const source of sources){
        void Promise.resolve().then(source).then(reading=>asPoint(reading)).catch(()=>undefined).then(point=>{
          if(point||--pending===0)finish(point);
        });
      }
    },()=>finish());
  });
}

// A person may leave the confirmation dialog open. Recheck age on Send.
export function confirmedFix(preview:Promise<FreshPoint|undefined>,retry:(budget:number)=>Promise<FreshPoint|undefined>,budget=2000){
  const started=Date.now();
  return new Promise<FreshPoint|undefined>(resolve=>{
    const timer=setTimeout(()=>resolve(undefined),budget);
    void preview.then(point=>{
      const now=Date.now();
      if(point&&now-point.capturedAt<=25000&&point.capturedAt<=now+5000)return point;
      const remaining=budget-(now-started);
      return remaining>0?retry(remaining):undefined;
    }).catch(()=>undefined).then(point=>{clearTimeout(timer);resolve(point);});
  });
}
