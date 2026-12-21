import {useEffect,useState} from 'react';
import {Alert,Text,View} from 'react-native';
import {request} from './client';
import {useLanguage} from './Language';
import {Button,styles} from './Shell';
type Item={id:string;kind:'access'|'deletion';status:'pending'|'reviewing'|'closed';note?:string};
export function PrivacyRequests(){
 const {t}=useLanguage();
 const [rows,setRows]=useState<Item[]>([]);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState(false);
 async function load(kind?:Item['kind']){
  setBusy(true);setError(false);
  try{setRows(await request<Item[]>('account/privacy',kind?{kind}:undefined));}
  catch{setError(true);}
  finally{setBusy(false);}
 }
 useEffect(()=>{void load();},[]);
 function submit(kind:Item['kind']){
  Alert.alert(t(kind==='access'?'privacyAccess':'privacyDeletion'),t('privacyReview'),[
   {text:t('back'),style:'cancel'},{text:t('privacySubmit'),onPress:()=>void load(kind)}]);
 }
 return <View style={styles.card}>
  <Text accessibilityRole="header" style={styles.heading}>{t('privacyTitle')}</Text>
  <Text style={styles.body}>{t('privacyReview')}</Text>
  {(['access','deletion'] as const).map(kind=><Button key={kind} secondary disabled={busy||rows.some(r=>r.kind===kind&&r.status!=='closed')}
    label={t(kind==='access'?'privacyAccess':'privacyDeletion')} onPress={()=>submit(kind)}/>)}
  {rows.map(row=><View key={row.id}><Text style={styles.body}>{t(row.kind==='access'?'privacyAccess':'privacyDeletion')} · {t(row.status==='pending'?'privacyPending':row.status==='reviewing'?'privacyReviewing':'privacyClosed')}</Text>
    {!!row.note&&<Text style={styles.muted}>{row.note}</Text>}</View>)}
  {error&&<Text accessibilityRole="alert" style={styles.error}>{t('profileError')}</Text>}
  <Button secondary disabled={busy} label={t('profileReload')} onPress={()=>void load()}/>
 </View>;
}
