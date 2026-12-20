import {useLanguage} from './Language';
import {useEffect,useState} from 'react';
import {Text,View} from 'react-native';
import {fare,type Trip} from './client';
import {Button,styles} from './Shell';

export function PickupWait({trip,disabled,onNoShow}:{trip:Trip;disabled:boolean;onNoShow?:()=>void}){
  const {t}=useLanguage();
 const [seconds,setSeconds]=useState(0);
 useEffect(()=>{
  if(!trip.arrivedAt)return;
  const elapsed=Date.parse(trip.serverTime??new Date().toISOString())-Date.parse(trip.arrivedAt);
  const start=performance.now();
  const tick=()=>setSeconds(Math.max(0,Math.floor((elapsed+performance.now()-start)/1000)));
  tick();const timer=setInterval(tick,1000);return()=>clearInterval(timer);
 },[trip.arrivedAt,trip.serverTime]);
 const policy=trip.pickupPolicy;
 if(!policy||!trip.arrivedAt||trip.status!=='arrived')return null;
 const minutes=Math.max(0,Math.min(policy.no_show_minutes,Math.floor(seconds/60))-policy.free_minutes);
 return <View style={{gap:8,padding:12,backgroundColor:'#edf4ef',borderRadius:12}}>
  <Text style={styles.heading}>{t('waiting')} · {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</Text>
  <Text style={styles.body}>{t('minuteRate',{free:policy.free_minutes,rate:fare(policy.wait_minor)})}</Text>
  <Text style={styles.body}>{t('waitCharge')} · {fare(minutes*policy.wait_minor)}</Text>
  <Text style={styles.muted}>{t('waitingCap',{limit:policy.no_show_minutes,fee:fare(policy.cancel_minor)})}</Text>
  {onNoShow&&<Button secondary label={t('noShow')} disabled={disabled||seconds<policy.no_show_minutes*60} onPress={onNoShow}/>}
 </View>;
}
