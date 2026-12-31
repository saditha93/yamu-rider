import {localized as screenText} from './Language';
import {useEffect,useState} from 'react';
import {Text,TextInput,View,Share} from 'react-native';
import {fare,request} from './client';
import {Button,styles} from './Ui';
import {useLanguage} from './Language';
type Data={code:string;enabled:boolean;rewardMinor:number;referred:boolean;rewards:{code:string;rewardMinor:number;expiresAt:string;used:boolean}[]};
export function Referrals(){
 const {t}=useLanguage();
 const [data,setData]=useState<Data>();const [code,setCode]=useState('');const [error,setError]=useState('');const [busy,setBusy]=useState(false);
 async function load(body?:object){
  setBusy(true);setError('');
  try{setData(await request<Data>('referrals',body));}
  catch(e){setError(e instanceof Error?e.message:t('failed'));}
  finally{setBusy(false);}
 }
 useEffect(()=>{void load();},[]);
 return <View style={styles.card}><Text style={styles.heading}>{t('referrals')}</Text>
 {error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
 {data&&<><Text selectable style={styles.body}>{data.code}</Text>
 {data.enabled&&<><Text style={styles.body}>{fare(data.rewardMinor)} {screenText('copyWalletReward')}</Text>
 <Button secondary disabled={busy} label={screenText('uiShareReferral')} onPress={()=>void Share.share({message:'Yamu referral: '+data.code})}/>
 {!data.referred&&<><TextInput accessibilityLabel={t('referralCode')} style={styles.input} value={code} onChangeText={setCode} autoCapitalize="characters" maxLength={32}/><Button label={t('applyPromo')} disabled={busy||code.trim().length!==32} onPress={()=>void load({code})}/></>}
 </>}
 {data.rewards.map(r=><View key={r.code}><Text selectable style={styles.body}>{r.code} · {fare(r.rewardMinor)}</Text><Text style={styles.muted}>{r.used?'Used':new Date(r.expiresAt).toLocaleDateString()}</Text></View>)}</>}
 <Button secondary label={t('pReward')} disabled={busy} onPress={()=>void load()}/></View>;
}
