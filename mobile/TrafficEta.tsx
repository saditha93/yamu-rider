import {localized as screenText} from './Language';
import {useEffect,useState} from 'react';
import {AppState,Text} from 'react-native';
import {request} from './client';
import {styles} from './Ui';

type Eta={seconds:number;calculatedAt:string;phase:string};
export function TrafficEta({id,phase}:{id:string;phase:'assigned'|'in_progress'}){
  const [eta,setEta]=useState<Eta|null>(null);
  useEffect(()=>{
    let active=true,running=false;
    const controller=new AbortController();
    async function refresh(){
      if(running || AppState.currentState!=='active')return;
      running=true;
      try{
        const result=await request<{eta:Eta|null}>('trips/'+id+'/eta',undefined,controller.signal);
        if(active)setEta(result.eta);
      }catch{if(active)setEta(null);}
      finally{running=false;}
    }
    void refresh();
    const timer=setInterval(()=>void refresh(),15000);
    const sub=AppState.addEventListener('change',state=>{if(state==='active')void refresh();});
    return()=>{active=false;controller.abort();clearInterval(timer);sub.remove();};
  },[id,phase]);
  const usable=eta?.phase===phase && Date.now()-Date.parse(eta.calculatedAt)<300000;
  return <Text style={styles.body}>{usable?
    (phase==='assigned'?screenText('uiPickupEta'):screenText('uiDestinationEta'))+' · '+Math.max(1,Math.ceil(eta.seconds/60))+' min · Traffic-aware':
    'Traffic ETA unavailable · Waiting for a fresh route estimate'}</Text>;
}
