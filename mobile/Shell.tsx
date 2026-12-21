import {enrollPasskey,supportsPasskeys} from './passkeys';
import {PhoneAccess} from './PhoneAccess';
import {MobileProfile} from './MobileProfile';
import {PrivacyRequests} from './PrivacyRequests';
import { Places } from './Places';
import type { Point } from './PinMap';
import {Referrals} from './Referrals';
import {languages,useLanguage,type Message} from './Language';
import {HistoryList} from './History';
import {BrandEmblem,Contours,Icon,HeritageBackdrop,HeritageHero,OnboardingArt,Reveal,type IconName} from './Design';
import { RideAlerts } from './RideAlerts';
import { useSession } from './useSession';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, BackHandler, StatusBar, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { auth, fare, request, type Trip } from './client';

import {palette} from './HeritageAssets';

const colors = { ink: palette.ink, teal: palette['brand-primary'], amber: palette['brand-accent'], paper: palette['bg-canvas'], muted: palette['ink-secondary'] };
export const styles = StyleSheet.create({
  canvas: { backgroundColor: colors.paper, flex: 1 },
  header: { paddingTop: 10, paddingHorizontal: 20, paddingBottom: 12, backgroundColor: colors.teal, flexDirection: 'row', alignItems: 'center', gap: 10 },
  brand: { color: 'white', fontSize: 21, fontFamily: 'Fraunces_800ExtraBold', flex: 1 },
  authHeader: { paddingHorizontal:16,paddingTop:12,paddingBottom:15,borderBottomLeftRadius:24,borderBottomRightRadius:24,overflow:'hidden',gap:10 },
  authHeaderRow: { flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:8 },
  authTour: { minHeight:44,flexDirection:'row',gap:6,alignItems:'center',paddingHorizontal:9,borderRadius:13,backgroundColor:'rgba(255,255,255,0.14)' },
  authTourText: { color:'white',fontFamily:'PlusJakartaSans_700Bold',fontSize:12 },
  authBrand: { flexDirection:'row',alignItems:'center',gap:6 },
  authBrandText: { color:'white',fontFamily:'Fraunces_700Bold',fontSize:16 },
  authSegment: { padding:4,borderWidth:1,borderColor:'rgba(255,255,255,0.14)',borderRadius:14,backgroundColor:'rgba(0,0,0,0.22)' },
  authLink: {color:colors.teal,fontFamily:'PlusJakartaSans_700Bold',fontSize:14,textAlign:'center'},
  authSegmentLabel: { textAlign:'center',padding:8,borderRadius:10,backgroundColor:colors.amber,color:colors.ink,fontFamily:'PlusJakartaSans_700Bold' },
  page: { padding: 18, gap: 14, paddingBottom: 28 },
  card: { padding: 17, borderWidth: 1, borderColor: palette.border, borderRadius: 18, backgroundColor: 'white', gap: 12 },
  title: { fontSize: 31, lineHeight: 37, fontFamily: 'Fraunces_800ExtraBold', color: colors.ink, letterSpacing: -1.4 },
  heading: { fontSize: 20, fontFamily: 'Fraunces_700Bold', color: colors.ink },
  body: { fontSize: 16, fontFamily: 'PlusJakartaSans_400Regular', color: colors.ink },
  muted: { fontSize: 15, fontFamily: 'PlusJakartaSans_400Regular', color: colors.muted },
  error: { fontSize: 15, fontFamily: 'PlusJakartaSans_500Medium', color: palette.danger },
  input: { minHeight: 56, borderWidth: 1, borderColor: palette['border-strong'], paddingHorizontal: 14, borderRadius: 11, fontSize: 16, fontFamily: 'PlusJakartaSans_400Regular', color: colors.ink, backgroundColor: 'white' },
  passwordRow: { position: 'relative' },
  passwordInput: { paddingRight: 54 },
  eye: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 48, alignItems: 'center', justifyContent: 'center' },
  button: { minHeight: 58, paddingHorizontal: 16, paddingVertical: 11, borderRadius: 18, backgroundColor: colors.amber, justifyContent: 'center', alignItems: 'center', flexDirection:'row',gap:10 },
  secondary: { backgroundColor: '#F2EDE1' },
  disabled: { opacity: .5 },
  buttonText: { fontFamily: 'PlusJakartaSans_700Bold', color: colors.ink, fontSize: 15, textAlign:'center',flexShrink:1 },
  pin: { letterSpacing: 5, color: colors.teal, fontSize: 32, fontFamily: 'JetBrainsMono_700Bold' },
});

export function Button({ label, onPress, disabled, secondary, icon }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean; icon?:IconName }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled:!!disabled}} disabled={disabled}
    style={({pressed})=>[styles.button, secondary && styles.secondary, disabled && styles.disabled, pressed && {transform:[{scale:.96}],opacity:.9}]} onPress={onPress}>
    {icon&&<Icon name={icon} size={26}/>}<Text style={styles.buttonText}>{label}</Text>
  </Pressable>;
}

const receiptTime = new Intl.DateTimeFormat('en-LK', {
  timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short',
});

export function CashReceipt({ trip }: { trip: Trip }) {
  const {t}=useLanguage();
  if (!trip.cashRecordedAt) return <Text style={styles.error}>{t('noReceipt')}</Text>;
  return <View style={receiptStyles.panel}>
    {!!trip.discountMinor&&<Text style={styles.body}>{t('originalFare')} {fare(trip.originalFareMinor??trip.fareMinor)} · {t('discount')} {fare(trip.discountMinor)}</Text>}
    <View style={{flexDirection:"row",gap:10,alignItems:"center"}}><Icon name="check" size={28}/><Text style={[styles.heading,{flex:1}]}>{t('cashReceived')} · {fare(trip.fareMinor)}</Text></View>
    <Text style={styles.body}>{receiptTime.format(new Date(trip.cashRecordedAt))}</Text>
    <Text selectable style={styles.muted}>{t('receipt')} #{trip.id.slice(0, 12).toUpperCase()}</Text>
  </View>;
}

const receiptStyles = StyleSheet.create({
  panel: { padding: 14, gap: 6, borderRadius: 12, backgroundColor: '#e7f4ed' },
});

export type PlaceSelection={routeId:string;point:Point;key:'pickup'|'dropoff';label?:string};
function PlacesTab({choose}:{choose:(selection:PlaceSelection)=>void}){
  const {t}=useLanguage();
  const [areas,setAreas]=useState<{id:string;pickup:string;center?:unknown}[]>();
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const ctrl=new AbortController();
    request<NonNullable<typeof areas>>('routes',undefined,ctrl.signal)
      .then(data=>{if(!ctrl.signal.aborted)setAreas(data.filter(area=>!!area.center));})
      .catch(()=>{if(!ctrl.signal.aborted)setFailed(true);});
    return()=>ctrl.abort();
  },[]);
  if(failed)return <Text role="alert" style={styles.error}>{t('stale')}</Text>;
  if(!areas)return <Text accessibilityLiveRegion="polite" style={styles.muted}>{t('saved')}</Text>;
  return <>{areas.map(area=><View style={styles.card} key={area.id}>
    {areas.length>1&&<Text style={styles.heading}>{area.pickup}</Text>}
    <Places routeId={area.id} disabled={false} standalone choose={(point,key,label)=>choose({routeId:area.id,point,key,label})}/>
  </View>)}</>;
}

const tour: ReadonlyArray<{icon:IconName;title:Message}> = [
  {icon:'route',title:'tourRoute'},
  {icon:'car',title:'tourFare'},
  {icon:'key',title:'tourPin'},
];

export function Shell({ role, children, onChoosePlace }: { role: 'rider' | 'driver'; children: ReactNode;onChoosePlace?:(selection:PlaceSelection)=>boolean }) {
  const {t,language,select}=useLanguage();
  const [languageBusy,setLanguageBusy]=useState(false);
  const [languageError,setLanguageError]=useState(false);
  const languagePicker=<View style={styles.card}>
    <Text style={styles.heading}>{t('language')}</Text>
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{(Object.keys(languages) as (keyof typeof languages)[]).map(code=>
      <Pressable key={code} accessibilityRole="radio" accessibilityState={{checked:language===code,disabled:languageBusy}}
        disabled={languageBusy} onPress={async()=>{setLanguageBusy(true);setLanguageError(false);try{await select(code);}catch{setLanguageError(true);}finally{setLanguageBusy(false);}}}
        style={{padding:12,borderRadius:10,backgroundColor:language===code?'#FFE3A4':'white'}}>
        <Text style={styles.body}>{languages[code]}</Text>
      </Pressable>)}</View>
    {languageError&&<Text accessibilityRole="alert" style={styles.error}>{t('saveError')}</Text>}
  </View>;

  const { access, error, busy, signIn, signInWithPasskey, verifyEmailRegistration, verifyRecovery, signOut, restore, biometric, label, enabled, notice, hidden, usePassword } = useSession(role);
  const [authMode,setAuthMode]=useState<'email'|'passkey'|'register'|'recover'>('email');
  const [tourStep,setTourStep]=useState<number>();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passkeyBusy,setPasskeyBusy]=useState(false);
  const [passkeyMessage,setPasskeyMessage]=useState<Message>();
  const [changeMobile,setChangeMobile]=useState(false);
  const phoneVerificationEnabled=process.env.EXPO_PUBLIC_PHONE_AUTH==='1';
  const [account, setAccount] = useState(false);
  const [section,setSection]=useState<'rides'|'places'>();
  const scroll=useRef<ScrollView>(null);
  useEffect(()=>{
    if(!section&&!account)return;
    const back=BackHandler.addEventListener('hardwareBackPress',()=>{
      setSection(undefined);
      setAccount(false);
      return true;
    });
    return()=>back.remove();
  },[section,account]);
  useEffect(()=>{if(access!=='ready')setSection(undefined);},[access]);
  useEffect(()=>{if(access!=='ready')setAccount(false);},[access]);
  useEffect(()=>{if(!account)setChangeMobile(false);},[account]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') setShowPassword(false);
    });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (access !== 'login') {
      setAuthMode('email');
      setEmail('');
      setPassword('');
      setShowPassword(false);
    }
  }, [access]);
  async function addPasskey(){
    if(passkeyBusy)return;
    setPasskeyBusy(true);setPasskeyMessage(undefined);
    try{setPasskeyMessage(await enrollPasskey()?'passkeyAdded':'passkeyError');}
    catch{setPasskeyMessage('passkeyError');}
    finally{setPasskeyBusy(false);}
  }
  async function submit() {
    setShowPassword(false);
    await signIn(email, password);
    setPassword('');
  }
  return <SafeAreaProvider><SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.teal }}><KeyboardAvoidingView style={styles.canvas} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <Contours/><StatusBar barStyle="light-content" backgroundColor={colors.teal}/>{access==='login'&&auth
      ? <View style={styles.authHeader}>
          <HeritageBackdrop/>
          <View style={styles.authHeaderRow}>
            <Pressable accessibilityRole="button" accessibilityLabel={t(tourStep===undefined?'howItWorks':'signIn')}
              onPress={()=>setTourStep(tourStep===undefined?0:undefined)} style={[styles.authTour,tourStep!==undefined&&{minWidth:44,justifyContent:'center'}]}>
              <Icon name={tourStep===undefined?'route':'x'} size={tourStep===undefined?16:22} color="white"/>
              {tourStep===undefined&&<Text style={styles.authTourText}>{t('howItWorks')}</Text>}
            </Pressable>
            <View style={styles.authBrand}><BrandEmblem size={26}/><Text style={styles.authBrandText}>{role==='driver'?'Yamu Driver':'Yamu'}</Text></View>
          </View>
          {tourStep===undefined&&<View style={[styles.authSegment,{flexDirection:'row',flexWrap:'wrap',gap:4}]} accessibilityRole="tablist">
            {(['email','register'] as const).map(mode=><Pressable key={mode} accessibilityRole="tab" accessibilityState={{selected:mode===authMode||(mode==='email'&&['recover','passkey'].includes(authMode))}}
              disabled={busy} onPress={()=>{setAuthMode(mode);setPassword('');setShowPassword(false);}} style={{flex:1}}>
              <Text style={[styles.authSegmentLabel,mode!==authMode&&!(mode==='email'&&['recover','passkey'].includes(authMode))&&{backgroundColor:'transparent',color:'white'}]}>{t(mode==='register'?'completeRegistration':'signIn')}</Text>
            </Pressable>)}
          </View>}
        </View>
      : <View style={styles.header}><BrandEmblem/><Text style={styles.brand}>{role === 'driver' ? 'Yamu Driver' : 'Yamu'}</Text>{access==='ready'&&<Pressable accessibilityRole="button" accessibilityLabel={t('account')} onPress={()=>setAccount(true)} style={{padding:13,backgroundColor:'#ffffff18',borderRadius:14}}><Icon name="user" color="white"/></Pressable>}</View>}
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
      {!auth ? <Text style={styles.body}>Set up the API and sign-in environment for this build.</Text> : access === 'checking' || access === 'clearing' ?
        <Text accessibilityLiveRegion="polite" style={styles.body}>{access === 'checking' ? 'Checking your session…' : 'Signing out…'}</Text>
      : access === 'login' && tourStep!==undefined ? <>
        <HeritageHero key={tourStep} icon={tour[tourStep].icon} title={t(role==='rider'?'riderWelcome':'driverWelcome')} ><OnboardingArt step={tourStep}/><View style={{flexDirection:'row',justifyContent:'center',gap:7}}>
          {tour.map(({title},index)=><Pressable key={title} accessibilityRole="button" accessibilityLabel={t(title)} accessibilityState={{selected:index===tourStep}} onPress={()=>setTourStep(index)} hitSlop={10} style={{width:index===tourStep?26:8,height:8,borderRadius:99,backgroundColor:index===tourStep?colors.amber:'rgba(255,255,255,0.32)'}}/>)}
        </View></HeritageHero>
        <Reveal duration={230}><Text accessibilityRole="header" style={[styles.heading,{color:colors.teal,fontSize:21}]}>{t(tour[tourStep].title)}</Text></Reveal>
        <Button label={t(tourStep===tour.length-1?'signIn':'next')} onPress={()=>setTourStep(tourStep===tour.length-1?undefined:tourStep+1)}/>
        {tourStep>0&&<Button secondary label={t('back')} onPress={()=>setTourStep(tourStep-1)}/>}
        {tourStep<tour.length-1&&<Button secondary label={t('signIn')} onPress={()=>setTourStep(undefined)}/>}
        {languagePicker}
      </> : access === 'locked' ? <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.title}>Welcome back</Text>
        <Text style={styles.body}>{label ? 'Unlock to continue your ride.' : 'Biometrics unavailable. Sign in with your password to reset unlock.'}</Text>
        {!!notice && <Text accessibilityRole="alert" style={styles.error}>{notice}</Text>}
        {label && <Button disabled={busy} label={'Unlock with ' + label} onPress={() => void biometric('unlock')} />}
        <Button secondary disabled={busy} label="Use password instead" onPress={usePassword} />
      </View> : access === 'offer' ? <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>Use {label} next time?</Text>
        <Text style={styles.body}>Unlock on this phone after restarting or after a minute away. Anyone enrolled on this phone can unlock your account.</Text>
        {!!notice && <Text accessibilityRole="alert" style={styles.error}>{notice}</Text>}
        <Button disabled={busy} label={'Enable ' + label} onPress={() => void biometric('enable')} />
        <Button secondary disabled={busy} label="Not now" onPress={() => void biometric('skip')} />
      </View> : access === 'clearFailed' ? <View style={styles.card}>
        <Text accessibilityRole="alert" style={styles.error}>Could not confirm sign-out. Try again before sharing this device.</Text>
        <Button label="Retry sign-out" onPress={() => void signOut()} />
      </View> : access === 'retry' ? <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>Reconnecting…</Text>
        <Text style={styles.body}>We’ll check your session again automatically. Check your connection or retry now.</Text>
        <Button label="Retry now" onPress={() => void restore()} />
        <Button secondary label={t('signOut')} onPress={() => void signOut()} />
      </View> : access === 'ready' ? <>
        <View style={{display:!section&&!account?'flex':'none',gap:14}}>{children}</View>
        {account&&<Reveal key="profile" duration={220}><Text style={styles.title}>{t('account')}</Text><MobileProfile/><PrivacyRequests/>{languagePicker}<Referrals/><View style={styles.card}><RideAlerts role={role}/>
        {!!notice && <Text accessibilityRole="alert" style={styles.error}>{notice}</Text>}
        {label && <Button secondary disabled={busy} label={enabled ? 'Turn off biometric unlock' : 'Enable ' + label}
          onPress={() => void biometric(enabled ? 'disable' : 'enable')} />}
        {supportsPasskeys()&&<Button secondary icon="shield" disabled={busy||passkeyBusy} label={t('addPasskey')} onPress={()=>void addPasskey()}/>}
        {passkeyMessage&&<Text accessibilityLiveRegion="polite" style={styles.body}>{t(passkeyMessage)}</Text>}
        {phoneVerificationEnabled&&<Button secondary icon="phone" disabled={busy||passkeyBusy} label={t(changeMobile?'back':'changeMobile')} onPress={()=>setChangeMobile(value=>!value)}/>}
        {phoneVerificationEnabled&&changeMobile&&<PhoneAccess changeNumber register={false} busy={busy} error=""/>}
        <Button secondary disabled={busy} label={t('signOut')} onPress={() => {setAccount(false);setPasskeyMessage(undefined);void signOut();}} /></View></Reveal>}
        {section&&<Reveal key={section} duration={220}>
          <Text accessibilityRole="header" style={styles.title}>{t(section==='rides'?'activity':'places')}</Text>
          {section==='rides'?<HistoryList/>:<PlacesTab choose={selection=>{if(onChoosePlace?.(selection)){setSection(undefined);scroll.current?.scrollTo({y:0,animated:false});}}}/>}
        </Reveal>}
      </> : authMode==='passkey' ? <>
        <Reveal duration={230}><View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>{t('usePasskey')}</Text>
          {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <Button icon="shield" disabled={busy} label={t(busy?'signingIn':'continue')} onPress={()=>void signInWithPasskey()}/>
        </View></Reveal>
        {languagePicker}
      </> : authMode!=='email' ? <><PhoneAccess key={authMode} register={authMode==='register'} error={error} busy={busy} recover={authMode==='recover'} verify={authMode==='register'?verifyEmailRegistration:verifyRecovery} emailRegistration={authMode==='register'}/>{languagePicker}</> : <>
        <Reveal duration={230}><View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>{t('signIn')}</Text>
          <Text style={styles.body}>{t('email')}</Text>
          <TextInput accessibilityLabel={t('email')} autoCapitalize="none" autoComplete="email" autoCorrect={false} keyboardType="email-address" style={styles.input} value={email} onChangeText={setEmail} />
          <Text style={styles.body}>{t('password')}</Text>
          <View style={styles.passwordRow}>
            <TextInput accessibilityLabel={t('password')} autoComplete="current-password"
              autoCapitalize="none" autoCorrect={false} secureTextEntry={!showPassword}
              style={[styles.input, styles.passwordInput]} value={password} onChangeText={setPassword} />
            <Pressable accessibilityRole="button" disabled={busy} style={({pressed})=>[styles.eye, (pressed||busy)&&styles.disabled]}
              accessibilityLabel={t(showPassword?'hidePassword':'showPassword')}
              onPress={() => setShowPassword(visible => !visible)}>
              <Svg width={23} height={23} viewBox="0 0 24 24" fill="none"
                stroke={colors.teal} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M2 12Q6 5 12 5T22 12Q18 19 12 19T2 12Z" />
                <Circle cx={12} cy={12} r={3} />
                {showPassword && <Path d="M3 3L21 21" />}
              </Svg>
            </Pressable>
          </View>
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <Button icon="lock" label={t(busy?'signingIn':'signIn')} disabled={!email.trim() || !password || busy} onPress={() => void submit()} />
          <Pressable accessibilityRole="button" disabled={busy} onPress={()=>{setAuthMode('recover');setPassword('');setShowPassword(false);}} style={{minHeight:44,alignItems:'center',justifyContent:'center'}}><Text style={[styles.authLink]}>{t('emailCodeSignIn')}</Text></Pressable>
          {supportsPasskeys()&&<Button secondary icon="shield" disabled={busy} label={t('usePasskey')} onPress={()=>setAuthMode('passkey')}/>}
        </View></Reveal>
        {languagePicker}
      </>}
    </ScrollView>
    {access==='ready'&&<SafeAreaView edges={['bottom']} style={{backgroundColor:palette['bg-surface'],borderTopWidth:1,borderColor:palette.border}}>
      <View style={{flexDirection:'row',paddingHorizontal:8,paddingVertical:6}}>
        {([['home','ride','navigation'], ['rides','activity','receipt'], ['places','places','mapPin'], ['account','account','user']] as const).map(([item,label,icon])=>{
          const selected=item==='home'&&!section&&!account||item===section||item==='account'&&account;
          const color=selected?palette['brand-primary']:palette['ink-secondary'];
          return <Pressable key={item} accessibilityRole="tab" accessibilityState={{selected}} accessibilityLabel={t(label)} onPress={()=>{
            setAccount(item==='account');
            setSection(item==='home'||item==='account'?undefined:item);
            scroll.current?.scrollTo({y:0,animated:false});
          }} style={{flex:1,minHeight:48,borderRadius:12,backgroundColor:selected?palette['brand-accent-soft']:palette['bg-surface'],transform:[{translateY:selected?-1:0}],alignItems:'center',justifyContent:'center',padding:5,gap:3}}>
            <Icon name={icon} size={18} color={color}/><Text style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color,textAlign:'center'}}>{t(label)}</Text>
          </Pressable>;
        })}
      </View>
    </SafeAreaView>}
    {hidden && <View style={[StyleSheet.absoluteFill, {backgroundColor: colors.teal}]} />}
  </KeyboardAvoidingView></SafeAreaView></SafeAreaProvider>;
}

export function useForegroundRefresh(load: (signal: AbortSignal) => Promise<void>) {
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let running = false;
    async function poll() {
      if (running || controller.signal.aborted) return;
      clearTimeout(timer);
      running = true;
      try { if (AppState.currentState === 'active' || AppState.currentState === null) await load(controller.signal); }
      finally {
        running = false;
        if (!controller.signal.aborted) timer = setTimeout(poll, 5000);
      }
    }
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void poll();
    });
    void poll();
    return () => { controller.abort(); clearTimeout(timer); subscription.remove(); };
  }, [load]);
}
