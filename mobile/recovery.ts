// One read at a time. A burst during a read needs exactly one trailing refresh.
export function recoveryLoop(read: (signal:AbortSignal)=>Promise<boolean | void>, visible:()=>boolean,activeTrip=false) {
  let timer:ReturnType<typeof setTimeout>|undefined;
  let current:AbortController|undefined;
  let queued=false, connected=false, stopped=false, failures=0;
  function pause(){
    clearTimeout(timer);
    queued=false;
    current?.abort();
  }
  async function refresh(){
    if(stopped || !visible()) return;
    if(current){ queued=true; return; }
    clearTimeout(timer);
    const controller=new AbortController();
    current=controller;
    let ok=false;
    try { ok=(await read(controller.signal))!==false; }
    catch { /* The caller owns the connection warning. */ }
    finally {
      current=undefined;
      if(!controller.signal.aborted) failures=ok?0:Math.min(5,failures+1);
      if(!stopped && visible()){
        // Keep the ordinary backoff for idle screens, but don't leave a ride
        // waiting for a 30-second retry after connectivity returns.
        const retry = Math.min(activeTrip ? 5000 : 30000, 2000 * 2 ** (failures - 1));
        const delay = queued ? 0 : failures ? retry : activeTrip ? 3000 : connected ? 15000 : 5000;
        queued=false;
        timer=setTimeout(refresh,delay);
      }
    }
  }
  function connection(up:boolean){
    if(stopped || connected===up)return;
    connected=up;
    void refresh();
  }
  return {refresh,connection,pause,stop(){stopped=true;pause();}};
}
