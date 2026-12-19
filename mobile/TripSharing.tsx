import {useEffect,useState} from 'react';
import {AppState,Share,Text,View} from 'react-native';
import {Button,styles} from './Shell';
import {request} from './client';

const shareSite=process.env.EXPO_PUBLIC_API_URL==='https://api-staging.yamu.taxi'?'https://downloads.yamu.taxi/share':'https://yamu.taxi/share';
export function TripSharing({id}:{id:string}){
  const [active,setActive]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    let current=true;
    function refresh(){
      request<{active:boolean}>('trips/'+id+'/sharing').then(value=>{if(current)setActive(value.active);}).catch(()=>{if(current)setError('Could not check sharing status.');});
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
    }catch(e){setError(e instanceof Error?e.message:'Could not update trip sharing.');}
    finally{setBusy(false);}
  }
  return <View style={{gap:8,backgroundColor:'#edf4ef',padding:12,borderRadius:12}}>
    <Text style={styles.heading}>Trip safety</Text>
    <Text style={styles.muted}>Share your live trip status and vehicle location with someone you trust. Anyone with the link can view it until it expires or you stop sharing.</Text>
    <Button secondary label={active?'Replace and share link':'Share live trip'} disabled={busy} onPress={()=>void change(false)}/>
    {active&&<Button secondary label="Stop sharing" disabled={busy} onPress={()=>void change(true)}/>}
    {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
  </View>;
}
