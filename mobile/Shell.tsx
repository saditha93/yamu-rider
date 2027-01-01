import {localized as screenText} from './Language';
import {enrollPasskey,supportsPasskeys} from './passkeys';
import {PhoneAccess} from './PhoneAccess';
import {Safety} from './Safety';
import {MobileProfile} from './MobileProfile';
import {PrivacyRequests} from './PrivacyRequests';
import { Places } from './Places';
import type { Point } from './PinMap';
import {Referrals} from './Referrals';
import {languages,useLanguage,type Message} from './Language';
import {HistoryList} from './History';
import {BrandEmblem,Icon,OnboardingArt,Reveal,YamuLoader,type IconName} from './Design';
import { useRideAlerts } from './RideAlerts';
import { useSession } from './useSession';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, BackHandler, StatusBar, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import * as SecureStore from 'expo-secure-store';
import { auth, request } from './client';
import {Button,styles} from './Ui';

const LANGUAGE_CHOSEN_KEY = 'yamu-rider-language-chosen';
const LANGUAGE_STORED_KEY = 'yamu-mobile-language';

const sheetCopy = {
  selectLanguage: {
    en: 'Select your language',
    si: 'ඔබේ භාෂාව තෝරන්න',
    ta: 'உங்கள் மொழியைத் தேர்ந்தெடுக்கவும்',
  },
} as const;

export type PlaceSelection={routeId:string;point:Point;key:'pickup'|'dropoff';label?:string};
export type RebookDraft={routeId?:string;packageId?:string;pickup:Point;dropoff:Point;stops:Point[];pickupLabel?:string;dropoffLabel?:string};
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
  if(!areas)return <YamuLoader compact label={t('saved')}/>;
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

export function Shell({ role, children, onChoosePlace, onRebook, onOpenAccount }: { role: 'rider' | 'driver'; children: (visible: boolean) => ReactNode;onChoosePlace?:(selection:PlaceSelection)=>boolean;onRebook?:(draft:RebookDraft)=>boolean;onOpenAccount?:()=>void }) {
  const {t,language,select}=useLanguage();
  const [languageBusy,setLanguageBusy]=useState(false);
  const [languageError,setLanguageError]=useState(false);
  const [needsFirstLanguage,setNeedsFirstLanguage]=useState(false);
  const [firstTimeGate,setFirstTimeGate]=useState(false);
  const [languageSheetOpen,setLanguageSheetOpen]=useState(false);

  useEffect(()=>{
    let alive=true;
    void (async()=>{
      try{
        const [chosen,saved]=await Promise.all([
          SecureStore.getItemAsync(LANGUAGE_CHOSEN_KEY),
          SecureStore.getItemAsync(LANGUAGE_STORED_KEY),
        ]);
        if(alive&&!chosen&&!saved){
          setNeedsFirstLanguage(true);
          setFirstTimeGate(true);
        }
      }catch{
        // SecureStore unavailable; skip first-launch language prompt cleanly.
      }
    })();
    return()=>{alive=false;};
  },[]);

  async function chooseLanguage(code:keyof typeof languages){
    setLanguageBusy(true);
    setLanguageError(false);
    try{
      await select(code);
      await SecureStore.setItemAsync(LANGUAGE_CHOSEN_KEY,'1').catch(()=>{});
      setNeedsFirstLanguage(false);
      setFirstTimeGate(false);
      setLanguageSheetOpen(false);
    }catch{
      setLanguageError(true);
    }finally{
      setLanguageBusy(false);
    }
  }

  function openLanguageSheet(){
    setLanguageError(false);
    setFirstTimeGate(false);
    setLanguageSheetOpen(true);
  }

  const languagePill=<Pressable accessibilityRole="button" accessibilityLabel={t('language')+': '+languages[language]} onPress={openLanguageSheet}
    style={({pressed})=>({flexDirection:'row',alignItems:'center',gap:5,paddingHorizontal:16,paddingVertical:8,borderRadius:999,borderWidth:1.2,borderColor:'#0B3F36',backgroundColor:'#FFFFFF',opacity:pressed?0.72:1})}>
    <Text style={{fontSize:13.5,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}}>{languages[language]}</Text>
    <Text style={{fontSize:10,color:'#546E68',marginTop:1}}>▾</Text>
  </Pressable>;

  const languagePicker=<View style={{backgroundColor:'#FFFFFF',borderRadius:16,padding:14,borderWidth:1,borderColor:'#E4DEC9',gap:8,width:'100%',maxWidth:480,alignSelf:'center'}}>
    <Text style={[styles.muted,{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',textTransform:'uppercase',letterSpacing:0.5}]}>{t('language')}</Text>
    <View style={{flexDirection:'row',gap:6}}>{(Object.keys(languages) as (keyof typeof languages)[]).map(code=>
      <Pressable key={code} accessibilityRole="radio" accessibilityState={{checked:language===code,disabled:languageBusy}}
        disabled={languageBusy} onPress={()=>void chooseLanguage(code)}
        style={({pressed})=>({flex:1,minHeight:42,alignItems:'center',justifyContent:'center',paddingHorizontal:8,paddingVertical:9,borderRadius:10,borderWidth:1.2,borderColor:language===code?'#0B3F36':'#E4DEC9',backgroundColor:language===code?'#FFB82E':'#F3EFE4',opacity:pressed?0.75:1})}>
        <Text numberOfLines={1} style={{fontSize:13,fontFamily:language===code?'PlusJakartaSans_700Bold':'PlusJakartaSans_500Medium',color:'#0B3F36'}}>{languages[code]}</Text>
      </Pressable>)}</View>
    {languageError&&<Text accessibilityRole="alert" style={styles.error}>{t('saveError')}</Text>}
  </View>;

  const { access, retryCheck, error, busy, signIn, signInWithPasskey, verifyEmailRegistration, verifyRecovery, signOut, restore, biometric, label, enabled, notice, hidden, usePassword } = useSession(role);
  const alertControl=useRideAlerts(role,access==='ready');
  const [authMode,setAuthMode]=useState<'code'|'email'|'passkey'|'register'>('code');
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
    if(needsFirstLanguage&&access==='login'){
      setLanguageSheetOpen(true);
    }
  },[needsFirstLanguage,access]);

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
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [authMode, tourStep]);
  useEffect(() => {
    if (access !== 'login') {
      setAuthMode('code');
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

  const isMapHome = access === 'ready' && !section && !account;

  return <SafeAreaProvider><SafeAreaView edges={access === 'ready' ? ['top', 'left', 'right'] : ['top', 'bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: '#FBF9F4' }}><KeyboardAvoidingView style={styles.canvas} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <StatusBar barStyle="dark-content" backgroundColor="#FBF9F4"/>

    {/* Warm white top bar ONLY on non-home signed-in tabs (Rides / Places / Profile) */}
    {access === 'ready' && (section || account) && (
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('back')} onPress={()=>{setSection(undefined);setAccount(false);}}
          style={{width:38,height:38,borderRadius:19,alignItems:'center',justifyContent:'center',backgroundColor:'#F3EFE4',borderWidth:1,borderColor:'#E4DEC9'}}>
          <View style={{transform:[{rotate:'180deg'}]}}><Icon name="arrow" size={18} color="#0B3F36"/></View>
        </Pressable>
        <BrandEmblem size={28}/>
        <Text numberOfLines={1} style={styles.brand}>{account ? t('account') : t(section === 'rides' ? 'activity' : 'places')}</Text>
      </View>
    )}

    {isMapHome ? (
      <View style={{ flex: 1, backgroundColor: '#FBF9F4' }}>
        {children(true)}
      </View>
    ) : (
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.page, access === 'login' && { flexGrow: 1, paddingTop: 16 }]}>
        {!auth ? <Text style={styles.body}>{screenText('uiSetUpTheApiAndSignIn')}</Text> : access === 'checking' || access === 'clearing' ?
          <YamuLoader label={access === 'checking' ? screenText('uiCheckingYourSession') : screenText('uiSigningOut')}/>
        : access === 'login' && tourStep!==undefined ? <View style={{gap:14}}>
          <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
            <View style={{flexDirection:'row',alignItems:'center',gap:8}}><BrandEmblem size={28}/><Text style={{fontFamily:'Fraunces_800ExtraBold',fontSize:18,color:'#0B3F36'}}>{role==='driver'?'Yamu Driver':'Yamu'}</Text></View>
            {languagePill}
          </View>
          <View style={{borderRadius:22,backgroundColor:'#0B3F36',padding:20,gap:14}}>
            <Text accessibilityRole="header" style={{fontSize:24,fontFamily:'Fraunces_800ExtraBold',color:'#FFFFFF'}}>{t(role==='rider'?'riderWelcome':'driverWelcome')}</Text>
            <OnboardingArt step={tourStep}/>
            <View style={{flexDirection:'row',justifyContent:'center',gap:7}}>
              {tour.map(({title},index)=><Pressable key={title} accessibilityRole="button" accessibilityLabel={t(title)} accessibilityState={{selected:index===tourStep}} onPress={()=>setTourStep(index)} hitSlop={10} style={{width:index===tourStep?26:8,height:8,borderRadius:99,backgroundColor:index===tourStep?'#FFB82E':'rgba(255,255,255,0.32)'}}/>)}
            </View>
          </View>
          <Reveal duration={200}><Text accessibilityRole="header" style={[styles.heading,{fontSize:20}]}>{t(tour[tourStep].title)}</Text></Reveal>
          <Button label={t(tourStep===tour.length-1?'signIn':'next')} onPress={()=>setTourStep(tourStep===tour.length-1?undefined:tourStep+1)}/>
          {tourStep>0&&<Button secondary label={t('back')} onPress={()=>setTourStep(tourStep-1)}/>}
          {tourStep<tour.length-1&&<Button secondary label={t('signIn')} onPress={()=>setTourStep(undefined)}/>}
        </View> : access === 'locked' ? <View style={styles.card}>
          <View style={{flexDirection:'row',alignItems:'center',gap:10}}><BrandEmblem size={32}/><Text accessibilityRole="header" style={styles.title}>{screenText('uiWelcomeBack')}</Text></View>
          <Text style={styles.body}>{label ? screenText('uiUnlockToContinueYourRide') : screenText('uiBiometricsUnavailableSignInWithYourPassword')}</Text>
          {!!notice && <Text accessibilityRole="alert" style={styles.error}>{notice}</Text>}
          {label && <Button disabled={busy} label={'Unlock with ' + label} onPress={() => void biometric('unlock')} />}
          <Button secondary disabled={busy} label={screenText('uiUsePasswordInstead')} onPress={usePassword} />
        </View> : access === 'offer' ? <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>{screenText('copyUnlockStart')} {label} {screenText('copyUnlockEnd')}</Text>
          <Text style={styles.body}>{screenText('copyUnlockInfo')}</Text>
          {!!notice && <Text accessibilityRole="alert" style={styles.error}>{notice}</Text>}
          <Button disabled={busy} label={'Enable ' + label} onPress={() => void biometric('enable')} />
          <Button secondary disabled={busy} label={screenText('uiNotNow')} onPress={() => void biometric('skip')} />
        </View> : access === 'clearFailed' ? <View style={styles.card}>
          <Text accessibilityRole="alert" style={styles.error}>{screenText('uiCouldNotConfirmSignOutTryAgain')}</Text>
          <Button label={screenText('uiRetrySignOut')} onPress={() => void signOut()} />
        </View> : access === 'retry' ? <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>{screenText('uiReconnecting')}</Text>
          <Text style={styles.body}>{screenText(retryCheck==='device'?'sessionDeviceRetry':retryCheck==='account'?'sessionAccountRetry':'uiWeLlCheckYourSessionAgainAutomatically')}</Text>
          <Button label={screenText('uiRetryNow')} onPress={() => void restore()} />
          <Button secondary label={t('signOut')} onPress={() => void signOut()} />
        </View> : access === 'ready' ? <>
          <View style={{display:'none'}}>{children(false)}</View>
          {account&&<Reveal key="profile" duration={200}><MobileProfile/><Safety/><PrivacyRequests/>{languagePicker}<Referrals/><View style={styles.card}>{alertControl}
          {!!notice && <Text accessibilityRole="alert" style={styles.error}>{notice}</Text>}
          {label && <Button secondary disabled={busy} label={enabled ? 'Turn off biometric unlock' : 'Enable ' + label}
            onPress={() => void biometric(enabled ? 'disable' : 'enable')} />}
          {supportsPasskeys()&&<Button secondary icon="shield" disabled={busy||passkeyBusy} label={t('addPasskey')} onPress={()=>void addPasskey()}/>}
          {passkeyMessage&&<Text accessibilityLiveRegion="polite" style={styles.body}>{t(passkeyMessage)}</Text>}
          {phoneVerificationEnabled&&<Button secondary icon="phone" disabled={busy||passkeyBusy} label={t(changeMobile?'back':'changeMobile')} onPress={()=>setChangeMobile(value=>!value)}/>}
          {phoneVerificationEnabled&&changeMobile&&<PhoneAccess changeNumber register={false} busy={busy} error=""/>}
          <Button secondary disabled={busy} label={t('signOut')} onPress={() => {setAccount(false);setPasskeyMessage(undefined);void signOut();}} /></View></Reveal>}
          {section&&<Reveal key={section} duration={200}>
            {section==='rides'?<HistoryList onRebook={draft=>{if(onRebook?.(draft)){setSection(undefined);scroll.current?.scrollTo({y:0,animated:false});}}}/>:<PlacesTab choose={selection=>{if(onChoosePlace?.(selection)){setSection(undefined);scroll.current?.scrollTo({y:0,animated:false});}}}/>}
          </Reveal>}
        </> : authMode==='passkey' ? <View style={{flex:1,width:'100%',maxWidth:460,alignSelf:'center',gap:16,paddingTop:8}}>
          <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10}}>
            <View style={{flexDirection:'row',alignItems:'center',gap:8}}><BrandEmblem size={28}/><Text style={{fontFamily:'Fraunces_800ExtraBold',fontSize:18,color:'#0B3F36'}}>{role==='driver'?'Yamu Driver':'Yamu'}</Text></View>
            {languagePill}
          </View>
          <Text accessibilityRole="header" style={styles.title}>{t('usePasskey')}</Text>
          {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <Button icon="shield" disabled={busy} label={t(busy?'signingIn':'continue')} onPress={()=>void signInWithPasskey()}/>
          <Pressable accessibilityRole="button" disabled={busy} onPress={()=>setAuthMode('code')} style={{minHeight:42,alignItems:'center',justifyContent:'center'}}>
            <Text style={styles.authLink}>{t('back')}</Text>
          </Pressable>
        </View> : authMode==='code'||authMode==='register' ? <View style={{flex:1,width:'100%',maxWidth:460,alignSelf:'center'}}>
          <PhoneAccess
            key={authMode}
            role={role}
            register={authMode==='register'}
            error={error}
            busy={busy}
            recover={authMode==='code'}
            verify={authMode==='register'?verifyEmailRegistration:verifyRecovery}
            emailRegistration={authMode==='register'}
            onUsePassword={authMode==='code'?()=>{setAuthMode('email');setPassword('');setShowPassword(false);}:undefined}
            onUsePasskey={authMode==='code'&&supportsPasskeys()?()=>setAuthMode('passkey'):undefined}
            onSwitchToRegister={authMode==='code'?()=>setAuthMode('register'):undefined}
            onSwitchToSignIn={authMode==='register'?()=>setAuthMode('code'):undefined}
            onOpenLanguage={openLanguageSheet}
            onSessionCreated={()=>void restore()}
          />
        </View> : <View style={{flex:1,width:'100%',maxWidth:460,alignSelf:'center',gap:14,paddingTop:8}}>
          <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10}}>
            <View style={{flexDirection:'row',alignItems:'center',gap:8}}><BrandEmblem size={28}/><Text style={{fontFamily:'Fraunces_800ExtraBold',fontSize:18,color:'#0B3F36'}}>{role==='driver'?'Yamu Driver':'Yamu'}</Text></View>
            {languagePill}
          </View>
          <Text accessibilityRole="header" style={styles.title}>{t('signIn')}</Text>
          <Text style={[styles.muted,{fontSize:14}]}>{t('email')}</Text>
          <TextInput accessibilityLabel={t('email')} placeholder="name@example.com" placeholderTextColor="#7C948E" autoCapitalize="none" autoComplete="email" autoCorrect={false} keyboardType="email-address" style={styles.input} value={email} onChangeText={setEmail} />
          <Text style={[styles.muted,{fontSize:14}]}>{t('password')}</Text>
          <View style={styles.passwordRow}>
            <TextInput accessibilityLabel={t('password')} placeholder="••••••••" placeholderTextColor="#7C948E" autoComplete="current-password"
              autoCapitalize="none" autoCorrect={false} secureTextEntry={!showPassword}
              style={[styles.input, styles.passwordInput]} value={password} onChangeText={setPassword} />
            <Pressable accessibilityRole="button" disabled={busy} style={({pressed})=>[styles.eye, (pressed||busy)&&styles.disabled]}
              accessibilityLabel={t(showPassword?'hidePassword':'showPassword')}
              onPress={() => setShowPassword(visible => !visible)}>
              <Svg width={22} height={22} viewBox="0 0 24 24" fill="none"
                stroke="#0B3F36" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M2 12Q6 5 12 5T22 12Q18 19 12 19T2 12Z" />
                <Circle cx={12} cy={12} r={3} />
                {showPassword && <Path d="M3 3L21 21" />}
              </Svg>
            </Pressable>
          </View>
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <Button icon="lock" label={t(busy?'signingIn':'signIn')} disabled={!email.trim() || !password || busy} onPress={() => void submit()} />
          <Pressable accessibilityRole="button" disabled={busy} onPress={()=>{setAuthMode('code');setPassword('');setShowPassword(false);}} style={{minHeight:42,alignItems:'center',justifyContent:'center'}}><Text style={styles.authLink}>{t('emailCodeSignIn')}</Text></Pressable>
          {supportsPasskeys()&&<Button secondary icon="shield" disabled={busy} label={t('usePasskey')} onPress={()=>setAuthMode('passkey')}/>}
        </View>}
      </ScrollView>
    )}

    {/* Crisp white minimal bottom tab bar with Ceylon Teal active state & Yamu Gold indicator */}
    {access==='ready'&&<SafeAreaView edges={['bottom']} style={{backgroundColor:'#FFFFFF',borderTopWidth:1,borderTopColor:'#E4DEC9'}}>
      <View style={{flexDirection:'row',paddingHorizontal:8,paddingVertical:6,gap:4,width:'100%',maxWidth:520,alignSelf:'center'}}>
        {([['home','ride','navigation'], ['rides','activity','receipt'], ['places','places','mapPin'], ['account','account','user']] as const).map(([item,labelKey,icon])=>{
          const selected=item==='home'&&!section&&!account||item===section||item==='account'&&account;
          const color=selected?'#0B3F36':'#546E68';
          return <Pressable key={item} accessibilityRole="tab" accessibilityState={{selected}} accessibilityLabel={t(labelKey)} onPress={()=>{
            if(item==='account') onOpenAccount?.();
            setAccount(item==='account');
            setSection(item==='home'||item==='account'?undefined:item);
            scroll.current?.scrollTo({y:0,animated:false});
          }} style={{flex:1,minHeight:48,borderRadius:12,alignItems:'center',justifyContent:'center',paddingHorizontal:4,paddingVertical:4,gap:3,position:'relative'}}>
            {selected&&<View style={{position:'absolute',top:-6,width:30,height:3.5,borderRadius:99,backgroundColor:'#FFB82E'}}/>}
            <Icon name={icon} size={19} color={color}/>
            <Text numberOfLines={1} style={{fontSize:11,fontFamily:selected?'PlusJakartaSans_700Bold':'PlusJakartaSans_500Medium',color,textAlign:'center'}}>{t(labelKey)}</Text>
          </Pressable>;
        })}
      </View>
    </SafeAreaView>}

    {/* First-launch Deep Ceylon Teal Splash & "Select your language" bottom sheet */}
    <Modal transparent visible={languageSheetOpen} animationType="fade" onRequestClose={()=>{if(!firstTimeGate&&!languageBusy)setLanguageSheetOpen(false);}}>
      <View style={{flex:1,backgroundColor:firstTimeGate?'#0B3F36':'rgba(11,63,54,0.52)',justifyContent:'flex-end'}}>
        {firstTimeGate ? (
          <View style={{flex:1,alignItems:'center',justifyContent:'center',paddingHorizontal:24,gap:12}}>
            <View style={{width:116,height:116,borderRadius:58,backgroundColor:'#145C4F',borderWidth:1.5,borderColor:'rgba(255,214,112,0.28)',alignItems:'center',justifyContent:'center'}}>
              <BrandEmblem size={72}/>
            </View>
            <Text style={{fontFamily:'Fraunces_800ExtraBold',fontSize:32,color:'#FFFFFF',letterSpacing:-0.5}}>{role==='driver'?'Yamu Driver':'Yamu'}</Text>
            <Text style={{fontFamily:'PlusJakartaSans_500Medium',fontSize:14,color:'#FFD670',textAlign:'center'}}>{role==='driver'?screenText('uiDriveEarnAcrossSriLanka'):screenText('uiYourSriLankaRideCompanion')}</Text>
          </View>
        ) : (
          <Pressable style={{flex:1}} accessibilityLabel={t('closeBookingPanel')} disabled={languageBusy} onPress={()=>setLanguageSheetOpen(false)}/>
        )}
        <SafeAreaView edges={['bottom']} accessibilityViewIsModal style={{backgroundColor:'#FFFFFF',borderTopLeftRadius:24,borderTopRightRadius:24,paddingTop:20,paddingHorizontal:22,paddingBottom:18,width:'100%',maxWidth:520,alignSelf:'center',shadowColor:'#0B3F36',shadowOffset:{width:0,height:-6},shadowOpacity:0.22,shadowRadius:18,elevation:14}}>
          <Text accessibilityRole="header" style={{fontFamily:'Fraunces_700Bold',fontSize:20,color:'#0B3F36',textAlign:'center',marginBottom:14}}>{sheetCopy.selectLanguage[language]}</Text>
          {(Object.keys(languages) as (keyof typeof languages)[]).map((code) => {
            const active = !firstTimeGate && language === code;
            return (
              <Pressable
                key={code}
                accessibilityRole="radio"
                accessibilityState={{checked: language === code, disabled: languageBusy}}
                disabled={languageBusy}
                onPress={() => void chooseLanguage(code)}
                style={({pressed}) => ({
                  minHeight: 56,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderTopWidth: 1,
                  borderTopColor: '#E4DEC9',
                  backgroundColor: pressed ? '#FBF9F4' : active ? '#FFFBEB' : '#FFFFFF',
                  opacity: languageBusy ? 0.65 : 1,
                })}
              >
                <Text style={{fontSize:17,fontFamily:active?'PlusJakartaSans_700Bold':'PlusJakartaSans_500Medium',color:active?'#0B3F36':'#102A26',textAlign:'center'}}>
                  {languages[code]}
                </Text>
                {active && (
                  <View style={{position:'absolute',right:8,width:24,height:24,borderRadius:12,backgroundColor:'#FFB82E',alignItems:'center',justifyContent:'center'}}>
                    <Icon name="check" size={13} color="#0B3F36"/>
                  </View>
                )}
              </Pressable>
            );
          })}
          {languageError&&<Text accessibilityRole="alert" style={[styles.error,{textAlign:'center',marginTop:8}]}>{t('saveError')}</Text>}
        </SafeAreaView>
      </View>
    </Modal>
    {hidden && <View style={[StyleSheet.absoluteFill, {backgroundColor: '#0B3F36'}]} />}
  </KeyboardAvoidingView></SafeAreaView></SafeAreaProvider>;
}
