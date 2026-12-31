import {useEffect,useRef,useState} from 'react';
import {AppState,Switch,Text,View} from 'react-native';
import {request,type Trip} from './client';
import {useLanguage} from './Language';
import {Button,styles} from './Ui';
import {observe,due,type Window} from './stopCheck';

type Prefs={checks:boolean;reminders:boolean;allowChecks:boolean;allowReminders:boolean;minutes:number;average:number|null};
const path='safety/preferences';
const listeners=new Set<(p:Prefs)=>void>();

export function usePreferences(enabled:boolean){
 const [prefs,set]=useState<Prefs>();
 const [failed,fail]=useState(false);
 useEffect(()=>{
   if(!enabled)return;
   let sequence=0;
   function update(p:Prefs){sequence++;set(p);fail(false);}
   function refresh(){
     if(AppState.currentState!=='active')return;
     const n=++sequence;
     request<Prefs>(path).then(p=>{if(n===sequence)update(p);}).catch(()=>{if(n===sequence){fail(true);set(undefined);}});
   }
   listeners.add(update);refresh();
   const timer=setInterval(refresh,60000);
   const sub=AppState.addEventListener('change',s=>{if(s==='active')refresh();});
   return ()=>{sequence++;listeners.delete(update);sub.remove();clearInterval(timer);};
 },[enabled]);
 return {prefs,failed};
}

export function Preferences({prefs,failed}:{prefs?:Prefs;failed:boolean}){
 const {t}=useLanguage();
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState(false);
 async function toggle(key:'checks'|'reminders'){
   if(!prefs||busy)return;
   setBusy(true);setError(false);
   try{
     const result=await request<Prefs>(path,{checks:prefs.checks,reminders:prefs.reminders,[key]:!prefs[key]});
     listeners.forEach(fn=>fn(result));
   }catch{setError(true);}finally{setBusy(false);}
 }
 return <View style={{gap:8}}>
   {prefs&&(['reminders','checks'] as const).map(key=>
     (key==='checks'?prefs.allowChecks:prefs.allowReminders)&&
     <View key={key} style={{flexDirection:'row',alignItems:'center',gap:10}}>
       <Text style={[styles.body,{flex:1}]}>{key==='checks'?t('longStop').replace('{n}',String(prefs.minutes)):t('sharePrompt')}</Text>
       <Switch accessibilityLabel={key==='checks'?t('longStop').replace('{n}',String(prefs.minutes)):t('sharePrompt')} disabled={busy} value={prefs[key]} onValueChange={()=>void toggle(key)}/>
     </View>)}
   {prefs?.allowChecks&&<Text style={styles.muted}>{t('checkHint')}</Text>}
   {prefs?.average!=null&&<Text style={styles.body}>{t('myPassengerRating')} · {prefs.average} / 5</Text>}
   {(error||failed)&&<Text role="alert" style={styles.error}>{t('prefsIssue')}</Text>}
 </View>;
}

export function StopPrompt({trip,prefs,onHelp}:{trip:Trip;prefs?:Prefs;onHelp:()=>void}){
 const {t}=useLanguage();
 const state=useRef<Window|undefined>(undefined);
 const [show,setShow]=useState(false);
 const enabled=trip.status==='in_progress'&&prefs?.allowChecks&&prefs.checks;
 useEffect(()=>{
   function reset(){state.current=undefined;setShow(false);}
   function check(){
     if(!enabled||!prefs||AppState.currentState!=='active')return reset();
     const map=trip.mapDetails;
     state.current=observe(state.current,trip.id,trip.driverLocation,map?[map.pickup,map.dropoff,...(map.stops??[])].filter(Boolean):[],Date.now());
     setShow(due(state.current,prefs.minutes));
   }
   check();
   const sub=AppState.addEventListener('change',reset);
   const timer=setInterval(check,5000);
   return ()=>{sub.remove();clearInterval(timer);};
 },[trip,enabled,prefs]);
 if(!show||!enabled)return null;
 return <View style={{padding:10,borderRadius:14,backgroundColor:'#FFF1D6',gap:8}}>
   <Text accessibilityRole="alert" style={styles.heading}>{t('checkOkay')}</Text>
   <Button label={t('iAmOkay')} onPress={()=>{if(state.current)state.current.dismissed=true;setShow(false);}}/>
   <Button secondary icon="shield" label={t('safetyCenter')} onPress={onHelp}/>
 </View>;
}
