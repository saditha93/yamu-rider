import {useState} from 'react';
import {Text,TextInput,View} from 'react-native';
import {auth} from './client';
import {useLanguage} from './Language';
import {Button,styles} from './Ui';
export function EmailChange({current,done}:{current:string;done:()=>void}){
 const {t}=useLanguage();
 const [target,setTarget]=useState('');
 const [code,setCode]=useState('');
 const [step,setStep]=useState<'entry'|'current'|'new'>('entry');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState(false);
 async function send(){
  if(!auth||busy)return;
  setBusy(true);setError(false);
  try{
   const {error}=await auth.auth.updateUser({email:target.trim().toLowerCase()});
   if(error)throw error;
   setStep(current?'current':'new');
  }catch{setError(true);}
  finally{setBusy(false);}
 }
 async function confirm(){
  if(!auth||busy)return;
  setBusy(true);setError(false);
  try{
   const before=await auth.auth.getUser();
   if(before.error||!before.data.user)throw Error();
   const {error}=await auth.auth.verifyOtp({email:step==='current'?current:target.trim().toLowerCase(),token:code,type:'email_change'});
   if(error)throw error;
   const identity=await auth.auth.getUser();
   if(identity.error||identity.data.user?.id!==before.data.user.id)throw Error();
   if(identity.data.user.email===target.trim().toLowerCase()){done();return;}
   if(step==='current'){setStep('new');setCode('');}
   else throw Error('Email change remains pending');
  }catch{setError(true);}
  finally{setBusy(false);}
 }
 return <View style={{gap:8}}>
  {step==='entry'?<>
   <Text style={styles.body}>{t('newEmail')}</Text>
   <TextInput style={styles.input} accessibilityLabel={t('newEmail')} autoComplete="email" keyboardType="email-address" autoCapitalize="none" editable={!busy} value={target} onChangeText={setTarget}/>
   <Button disabled={busy||!/^\S+@\S+\.\S+$/.test(target.trim())||target.trim().toLowerCase()===current.toLowerCase()} label={t('phoneSend')} onPress={()=>void send()}/>
  </>:<>
   <Text style={styles.body}>{t(step==='current'?'verifyCurrentEmail':'verifyNewEmail')}</Text>
   <Text style={styles.muted}>{step==='current'?current:target}</Text>
   <TextInput style={styles.input} accessibilityLabel={t('recoveryCode')} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} editable={!busy} value={code} onChangeText={v=>setCode(v.replace(/\D/g,'').slice(0,6))}/>
   <Button disabled={busy||code.length!==6} label={t('phoneVerify')} onPress={()=>void confirm()}/>
  </>}
  {error&&<Text accessibilityRole="alert" style={styles.error}>{t('profileError')}</Text>}
 </View>;
}
