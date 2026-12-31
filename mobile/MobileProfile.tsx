import {localized as screenText} from './Language';
import {useEffect,useState} from 'react';
import {Text,TextInput,View} from 'react-native';
import {palette} from './HeritageAssets';
import {EmailChange} from './EmailChange';
import {SavedCards,type SavedCard} from './SavedCards';
import {auth,request} from './client';
import {useLanguage} from './Language';
import {Button,styles} from './Ui';

export function MobileProfile(){
  const {t}=useLanguage();
  const [name,setName]=useState('');
  const [savedName,setSavedName]=useState('');
  const [email,setEmail]=useState('');
  const [phone,setPhone]=useState('');
  const [cards,setCards]=useState<SavedCard[]>([]);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const [saved,setSaved]=useState(false);
  const [editingName,setEditingName]=useState(false);
  const [editingEmail,setEditingEmail]=useState(false);
  const [attempt,setAttempt]=useState(0);

  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setFailed(false);
    Promise.all([request<{name:string}>('account/profile',undefined,controller.signal),auth?.auth.getUser(),request<SavedCard[]>('cards',undefined,controller.signal).catch(()=>null)])
      .then(([profile,identity,savedCards])=>{
        if(controller.signal.aborted)return;
        if(identity?.error||!identity?.data.user)throw Error();
        setName(profile.name);setSavedName(profile.name);
        setEmail(identity.data.user.email??'');
        setPhone(identity.data.user.phone??'');
        if(savedCards)setCards(savedCards);
      })
      .catch(()=>{if(!controller.signal.aborted)setFailed(true);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[attempt]);

  async function save(){
    if(busy||name.trim().length<2)return;
    setBusy(true);setFailed(false);setSaved(false);
    try{
      const profile=await request<{name:string}>('account/profile',{name:name.trim()});
      setName(profile.name);setSavedName(profile.name);setSaved(true);setEditingName(false);
    }catch{setFailed(true);}
    finally{setBusy(false);}
  }

  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.heading}>{t('profileDetails')}</Text>
    {loading?<Text style={styles.muted}>{t('profileLoading')}</Text>:<>
      <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
        <View style={{width:52,height:52,borderRadius:26,backgroundColor:palette['brand-primary'],alignItems:'center',justifyContent:'center'}}>
          <Text style={{fontFamily:'Fraunces_700Bold',fontSize:18,color:'white'}}>{savedName.trim().split(/\s+/).slice(0,2).map(word=>word[0]??'').join('').toUpperCase()}</Text>
        </View>
        <View style={{flex:1,minWidth:0}}>
          <Text style={styles.heading}>{savedName}</Text>
          {!!phone&&<Text style={styles.muted}>{phone.startsWith('+')?phone:'+'+phone}</Text>}
          {!!email&&<Text style={styles.muted}>{email}</Text>}
        </View>
      </View>
      <Button secondary icon="user" label={t(editingName?'back':'editName')} disabled={busy} onPress={()=>{setName(savedName);setEditingName(v=>!v);}}/>
      {editingName&&<>
      <Text style={styles.body}>{t('registrationName')}</Text>
      <TextInput accessibilityLabel={t('registrationName')} style={styles.input} autoComplete="name" value={name}
        editable={!busy} maxLength={100} onChangeText={value=>{setName(value);setSaved(false);}}/>
      <Button icon="check" label={t('saveProfile')} disabled={busy||!savedName||name.trim()===savedName||name.trim().length<2} onPress={()=>void save()}/>
      </>}
      <Button secondary icon="lock" label={t(editingEmail?'back':'changeEmail')} disabled={busy} onPress={()=>setEditingEmail(v=>!v)}/>
      {editingEmail&&<EmailChange current={email} done={()=>{setEditingEmail(false);setAttempt(v=>v+1);}}/>}
      <View style={{gap:8,padding:12,borderRadius:16,backgroundColor:palette['bg-surface-2'],borderWidth:1,borderColor:palette.border}}>
        <Text style={[styles.body,{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>{screenText('uiPaymentCards')}</Text>
        <Text style={[styles.muted,{fontSize:12}]}>{screenText('uiSaveAVisaOrMastercardForQuick')}</Text>
        <SavedCards cards={cards} onChange={setCards} mode="rider"/>
      </View>
    </>}
    {saved&&<Text accessibilityLiveRegion="polite" style={styles.body}>{t('profileSaved')}</Text>}
    {failed&&<><Text accessibilityRole="alert" style={styles.error}>{t('profileError')}</Text>
      <Button secondary label={t('profileReload')} disabled={busy} onPress={()=>setAttempt(value=>value+1)}/></>}
  </View>;
}
