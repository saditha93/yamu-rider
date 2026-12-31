import {Preferences,StopPrompt,usePreferences} from './Safeguards';
import type {Trip} from './client';
import {localized as screenText} from './Language';
import {useLanguage} from './Language';
import {useEffect,useRef,useState} from 'react';
import {Alert,AppState,Linking,Modal,Platform,ScrollView,StatusBar,Text,TextInput,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {Icon,PulseHalo} from './Design';
import {Button,styles} from './Ui';
import {request} from './client';
import {confirmedFix} from './freshFix';
import {freshPosition} from './position';

type Contact={id:string;name:string;phone:string};
type Incident={id:string;category:string;createdAt:string;acknowledgedAt?:string;resolvedAt?:string;resolution?:string};
const categories=['Unsafe situation','Medical emergency','Accident','Other'] as const;
const labels={'Unsafe situation':'sosUnsafe','Medical emergency':'sosMedical','Accident':'sosCrash','Other':'sosOther'} as const;
const staging=process.env.EXPO_PUBLIC_API_URL==='https://api-staging.yamu.taxi';
const shareSite=staging?'https://downloads.yamu.taxi/share':'https://yamu.taxi/share';
export function Safety({tripId,trip}:{tripId?:string;trip?:Trip}){
  const {t}=useLanguage();
  const [open,setOpen]=useState(false);
  const preferences=usePreferences(open||!!tripId);
  const [contacts,setContacts]=useState<Contact[]>([]);
  const [incident,setIncident]=useState<Incident|null>(null);
  const [cfg,setCfg]=useState<{emergencyPoliceNumber?:string;emergencyAmbulanceNumber?:string;supportPhone?:string;supportEmail?:string}>({});
  const [name,setName]=useState('');
  const [phone,setPhone]=useState('');
  const [edit,setEdit]=useState<string>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const pending=useRef(false);
  const requestId=useRef<string|undefined>(undefined);
  useEffect(()=>{
    if(!open)return;
    let current=true;
    async function refresh(){try{const [list,status,pub]=await Promise.all([request<Contact[]>('safety/contacts'),request<{incident:Incident|null}>('safety/incident'),request<{emergencyPoliceNumber?:string;emergencyAmbulanceNumber?:string;supportPhone?:string;supportEmail?:string}>('config/public').catch(()=>null)]);if(current&&!pending.current){setContacts(list);setIncident(status.incident);if(pub)setCfg(pub);}}catch{if(current)setError(screenText('uiCouldNotRefreshSafetyInformationEmergencyCalling'));}}
    void refresh();const timer=setInterval(()=>void refresh(),5000);const sub=AppState.addEventListener('change',s=>{if(s==='active')void refresh();});
    return()=>{current=false;clearInterval(timer);sub.remove();};
  },[open]);
  async function run(work:()=>Promise<void>){if(pending.current)return;pending.current=true;setBusy(true);setError('');try{await work();}catch(e){setError(e instanceof Error?e.message:screenText('uiUnableToCompleteRequestTryAgain'));}finally{pending.current=false;setBusy(false);}}
  function dial(number:string,emergency=false){if(staging&&emergency){Alert.alert('Staging test',screenText('uiEmergencyDialingIsDisabledInTheStaging'));return;}void Linking.openURL('tel:'+number).catch(()=>setError('Could not open the phone dialer. Dial '+number+' directly.'));}
  function save(){const normalized=phone.replace(/[\s()-]/g,'').replace(/^0(?=\d{9}$)/,'+94');void run(async()=>{setContacts(await request<Contact[]>('safety/contacts',{action:'save',id:edit,name,phone:normalized}));setName('');setPhone('');setEdit(undefined);});}
  function report(category:typeof categories[number]){
    const preview=freshPosition(12000);
    Alert.alert(staging?screenText('uiSendTestSos'):screenText('uiSendSosToYamu'), t('sosConfirm'),[{text:t('uiCancel'),style:'cancel'},{text:screenText('uiSendSos'),style:'destructive',onPress:()=>void run(async()=>{
    requestId.current??=String(Date.now())+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2);
    const location=await confirmedFix(preview,freshPosition);
    setIncident(await request<Incident>('safety/incident',{requestId:requestId.current,category,location,tripId}));requestId.current=undefined;
  })}]);}
  function message(contact:Contact){void run(async()=>{let body=screenText('uiPleaseCheckOnMeIMayNeed');if(tripId){const share=await request<{token:string}>('trips/'+tripId+'/sharing',{action:'create'});body+=' Follow my ride: '+shareSite+'#'+share.token;}const separator=Platform.OS==='ios'?'&':'?';await Linking.openURL('sms:'+contact.phone+separator+'body='+encodeURIComponent(body));});}
  return <>{trip&&tripId&&<StopPrompt key={trip.id} trip={trip} prefs={preferences.prefs} onHelp={()=>setOpen(true)}/>}<PulseHalo active={!!tripId} color="#DC2626" radius={14}><View style={{backgroundColor:'#fbe9e5',borderRadius:14,padding:6}}><Button secondary icon="shield" label={t('safety')} onPress={()=>setOpen(true)}/></View></PulseHalo>
    <Modal visible={open} animationType="slide" onRequestClose={()=>setOpen(false)}><StatusBar barStyle="dark-content" backgroundColor="#f7f5ed"/><SafeAreaView edges={['top','bottom']} style={{flex:1,backgroundColor:'#f7f5ed'}}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:22,paddingBottom:32,gap:12,backgroundColor:'#f7f5ed',flexGrow:1}}>
      <View style={{flexDirection:"row",alignItems:"center",gap:12}}><Icon name="shield" size={33}/><Text style={styles.title}>{t('safetyCenter')}</Text></View>
      {staging&&<Text style={styles.muted}>{screenText('uiStagingSosIncidentsAreTestRecords')}</Text>}
      <Text style={styles.body}>{t('emergencyHelp')}</Text>
      <Button icon="phone" label={`${t('sosPolice')} · ${cfg.emergencyPoliceNumber || '119'}`} onPress={()=>dial(cfg.emergencyPoliceNumber || '119',true)}/>
      <Button icon="phone" label={`${t('sosAmbulance')} · ${cfg.emergencyAmbulanceNumber || '1990'}`} onPress={()=>dial(cfg.emergencyAmbulanceNumber || '1990',true)}/>
      {!!cfg.supportPhone&&<Button secondary icon="phone" label={`${t('sosSupport')} · ${cfg.supportPhone}`} onPress={()=>dial(cfg.supportPhone!)}/>}
      {!!cfg.supportEmail&&<Text style={styles.muted}>{screenText('copySupportMail')} {cfg.supportEmail}</Text>}
      <Text style={styles.heading}>{t('alertDispatch')}</Text>
      {incident&&!incident.resolvedAt?<View style={styles.card}><Text style={styles.heading}>{incident.acknowledgedAt?t('dispatchAcknowledged'):t('sosRecorded')}</Text><Text style={styles.body}>{t(labels[incident.category as keyof typeof labels]??'sosOther')}</Text></View>:<>{incident?.resolvedAt&&<Text style={styles.body}>{screenText('copyPastSos')} {incident.resolution}</Text>}{categories.map(category=><Button key={category} icon="alert" secondary disabled={busy} label={t(labels[category])+' · SOS'} onPress={()=>report(category)}/>)}</>}
      <Preferences {...preferences}/>
      <Text style={styles.heading}>{t('trustedContacts')}</Text><Text style={styles.muted}>{screenText('copyTrustedIntro')}</Text>
      {contacts.map(contact=><View key={contact.id} style={styles.card}><Text style={styles.heading}>{contact.name}</Text><Text style={styles.body}>{contact.phone}</Text><Button secondary icon="phone" label={'Call '+contact.name} onPress={()=>dial(contact.phone)}/><Button secondary icon="message" label={'Message '+contact.name} disabled={busy} onPress={()=>message(contact)}/><Button secondary label={screenText('uiEditContact')} disabled={busy} onPress={()=>{setEdit(contact.id);setName(contact.name);setPhone(contact.phone);}}/><Button secondary label={screenText('uiRemoveContact')} disabled={busy} onPress={()=>void run(async()=>{setContacts(await request<Contact[]>('safety/contacts',{action:'remove',id:contact.id}));if(edit===contact.id){setEdit(undefined);setName('');setPhone('');}})}/></View>)}
      {(contacts.length<5||edit)&&<><TextInput accessibilityLabel={t('contactName')} placeholder={t('contactName')} style={styles.input} value={name} onChangeText={setName} maxLength={80}/><TextInput accessibilityLabel={screenText('uiContactPhone')} placeholder={screenText('uiPhone94')} style={styles.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={24}/><Button label={edit?screenText('uiUpdateContact'):screenText('uiSaveTrustedContact')} disabled={busy||!name.trim()||!phone.trim()} onPress={save}/></>}
      {!!error&&<Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      <Button secondary label={t('closeSafety')} onPress={()=>setOpen(false)}/>
    </ScrollView></SafeAreaView></Modal></>;
}
