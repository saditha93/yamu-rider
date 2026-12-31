import {usePreferences} from './Safeguards';
import {localized as screenText} from './Language';
import {useLanguage} from './Language';
import {useEffect,useState} from 'react';
import {AppState,Share,Text,View} from 'react-native';
import {Button,styles} from './Ui';
import {request} from './client';

const shareSite=process.env.EXPO_PUBLIC_API_URL==='https://api-staging.yamu.taxi'?'https://downloads.yamu.taxi/share':'https://yamu.taxi/share';
export function TripSharing({id}:{id:string}){
  const {t}=useLanguage();
  const [active,setActive]=useState<boolean>();
  const {prefs}=usePreferences(true);
  const [skipped,skip]=useState(false);
  const remind=active===false&&prefs?.allowReminders&&prefs.reminders&&!skipped;
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    let current=true;
    function refresh(){
      request<{active:boolean}>('trips/'+id+'/sharing').then(value=>{if(current)setActive(value.active);}).catch(()=>{if(current)setError(screenText('uiCouldNotCheckSharingStatus'));});
    }
    refresh();
    const listener=AppState.addEventListener('change',state=>{if(state==='active')refresh();});
    return()=>{current=false;listener.remove();};
  },[id]);
  async function change(revoke:boolean){
    setBusy(true);setError('');
    try{
      const result=await request<{active:boolean;token?:string}>('trips/'+id+'/sharing',{action:revoke?'revoke':'create'});
      setActive(result.active);
      if(result.token)await Share.share({message:'Follow my Yamu trip. This link expires within four hours or when the ride ends. '+shareSite+'#'+result.token});
    }catch(e){setError(e instanceof Error?e.message:screenText('uiCouldNotUpdateTripSharing'));}
    finally{setBusy(false);}
  }
  return <View style={{gap:8,backgroundColor:'#edf4ef',padding:12,borderRadius:12}}>
    <Text style={styles.heading}>{t('tripSafety')}</Text>
    <Text style={styles.muted}>{remind?t('shareNudge'):t('shareDescription')}</Text>
    <Button secondary label={active?screenText('uiReplaceAndShareLink'):screenText('uiShareLiveTrip')} disabled={busy} onPress={()=>void change(false)}/>
    {remind&&<Button secondary label={t('skipNudge')} onPress={()=>skip(true)}/>}
    {active&&<Button secondary label={t('stopSharing')} disabled={busy} onPress={()=>void change(true)}/>}
    {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
  </View>;
}
