import {useLanguage} from './Language';
import {useEffect,useState} from 'react';
import {Text,View} from 'react-native';
import {palette} from './HeritageAssets';
import {Icon} from './Design';
import {fare,type Trip} from './client';
import {Button,styles} from './Ui';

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
 const freeSecs=policy.free_minutes*60;
 const inGrace=seconds<freeSecs;
 const graceLeft=Math.max(0,freeSecs-seconds);
 const minutes=Math.max(0,Math.min(policy.no_show_minutes,Math.floor(seconds/60))-policy.free_minutes);
 const liveFeeMinor=minutes*policy.wait_minor;
 return <View style={{gap:8,padding:13,backgroundColor:inGrace?'#edf4ef':'#FFF4DB',borderWidth:1.5,borderColor:inGrace?'#A7F3D0':'#F59E0B',borderRadius:15}}>
  <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
   <View style={{flexDirection:'row',alignItems:'center',gap:6,flex:1}}>
    <Icon name="clock" size={18} color={inGrace?'#047857':'#B45309'}/>
    <Text style={[styles.heading,{fontSize:15,color:inGrace?palette['brand-primary']:'#92400E'}]}>{t('waiting')} · {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</Text>
   </View>
   <View style={{paddingHorizontal:10,paddingVertical:4,borderRadius:99,backgroundColor:inGrace?'#D1FAE5':'#FEE2E2'}}>
    <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:inGrace?'#047857':'#B91C1C'}}>
     {inGrace?`Free ${Math.floor(graceLeft/60)}:${String(graceLeft%60).padStart(2,'0')} left`:`Wait fee ${fare(liveFeeMinor)}`}
    </Text>
   </View>
  </View>
  <View style={{height:6,borderRadius:99,backgroundColor:'rgba(15,61,62,0.12)',overflow:'hidden'}}>
   <View style={{height:6,borderRadius:99,backgroundColor:inGrace?'#10B981':'#E11D48',width:`${Math.min(100,Math.round(seconds/Math.max(1,policy.no_show_minutes*60)*100))}%`}}/>
  </View>
  <Text style={[styles.muted,{fontSize:12,color:inGrace?palette['ink-secondary']:'#78350F'}]}>{t('minuteRate',{free:policy.free_minutes,rate:fare(policy.wait_minor)})}</Text>
  <Text style={[styles.muted,{fontSize:11}]}>{t('waitingCap',{limit:policy.no_show_minutes,fee:fare(policy.cancel_minor)})}</Text>
  {onNoShow&&<Button secondary label={t('noShow')} disabled={disabled||seconds<policy.no_show_minutes*60} onPress={onNoShow}/>}
 </View>;
}
