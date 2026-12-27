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
import {BrandEmblem,Contours,Icon,HeritageBackdrop,HeritageHero,OnboardingArt,Reveal,YamuLoader,type IconName} from './Design';
import { RideAlerts } from './RideAlerts';
import { useSession } from './useSession';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, BackHandler, StatusBar, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { auth, fare, request, type Trip } from './client';

import {palette} from './HeritageAssets';

import {Button,colors,styles} from './Ui';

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

export function Shell({ role, children, onChoosePlace, onRebook }: { role: 'rider' | 'driver'; children: ReactNode;onChoosePlace?:(selection:PlaceSelection)=>boolean;onRebook?:(draft:RebookDraft)=>boolean }) {
  const {t,language,select}=useLanguage();
  const [languageBusy,setLanguageBusy]=useState(false);
  const [languageError,setLanguageError]=useState(false);
  const languagePicker=<View style={{backgroundColor:palette['bg-surface'],borderRadius:18,padding:12,borderWidth:1,borderColor:palette.border,gap:8,width:'100%',maxWidth:440,alignSelf:'center'}}>
    <Text style={[styles.muted,{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',textTransform:'uppercase',letterSpacing:0.6}]}>{t('language')}</Text>
    <View style={{flexDirection:'row',gap:6}}>{(Object.keys(languages) as (keyof typeof languages)[]).map(code=>
      <Pressable key={code} accessibilityRole="radio" accessibilityState={{checked:language===code,disabled:languageBusy}}
        disabled={languageBusy} onPress={async()=>{setLanguageBusy(true);setLanguageError(false);try{await select(code);}catch{setLanguageError(true);}finally{setLanguageBusy(false);}}}
        style={({pressed})=>({flex:1,minHeight:42,alignItems:'center',justifyContent:'center',paddingHorizontal:8,paddingVertical:9,borderRadius:12,borderWidth:1.5,borderColor:language===code?palette['brand-accent']:palette.border,backgroundColor:language===code?palette['brand-accent-soft']:palette['bg-surface-2'],opacity:pressed?0.75:1})}>
        <Text numberOfLines={1} style={[styles.body,{fontSize:13,fontFamily:language===code?'PlusJakartaSans_700Bold':'PlusJakartaSans_500Medium',color:language===code?palette['brand-primary']:palette.ink}]}>{languages[code]}</Text>
      </Pressable>)}</View>
    {languageError&&<Text accessibilityRole="alert" style={styles.error}>{t('saveError')}</Text>}
  </View>;

  const { access, error, busy, signIn, signInWithPasskey, verifyEmailRegistration, verifyRecovery, signOut, restore, biometric, label, enabled, notice, hidden, usePassword } = useSession(role);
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
  return <SafeAreaProvider><SafeAreaView edges={access === 'ready' ? ['top', 'left', 'right'] : ['top', 'bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.teal }}><KeyboardAvoidingView style={styles.canvas} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <Contours/><StatusBar barStyle="light-content" backgroundColor={colors.teal}/>{access==='login'&&auth
      ? <View style={styles.authHeader}>
          <HeritageBackdrop/>
          <View style={[styles.authHeaderRow,{gap:10}]}>
            <View style={[styles.authBrand,{flex:1,minWidth:0}]}>
              <BrandEmblem size={30}/>
              <View style={{flexShrink:1}}>
                <Text adjustsFontSizeToFit minimumFontScale={0.8} numberOfLines={1} style={styles.authBrandText}>{role==='driver'?'Yamu Driver':'Yamu'}</Text>
                <Text style={{fontSize:11,lineHeight:17,color:'rgba(255,255,255,0.78)',fontFamily:'PlusJakartaSans_500Medium'}}>{role==='driver'?screenText('uiDriveEarnAcrossSriLanka'):screenText('uiYourSriLankaRideCompanion')}</Text>
              </View>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={t(tourStep===undefined?'howItWorks':'signIn')}
              onPress={()=>setTourStep(tourStep===undefined?0:undefined)} style={[styles.authTour,{maxWidth:'42%'},tourStep!==undefined&&{minWidth:44,justifyContent:'center'}]}>
              <Icon name={tourStep===undefined?'route':'x'} size={tourStep===undefined?15:20} color="white"/>
              {tourStep===undefined&&<Text style={[styles.authTourText,{flexShrink:1,textAlign:'center'}]}>{t('howItWorks')}</Text>}
            </Pressable>
          </View>
          {tourStep===undefined&&<View style={[styles.authSegment,{flexDirection:'row',flexWrap:'wrap',gap:4}]} accessibilityRole="tablist">
            {(['code','register'] as const).map(mode=>{
              const selected=mode===authMode||(mode==='code'&&['email','passkey'].includes(authMode));
              return <Pressable key={mode} accessibilityRole="tab" accessibilityState={{selected}}
                disabled={busy} onPress={()=>{setAuthMode(mode);setPassword('');setShowPassword(false);}} style={{flex:1}}>
                <Text style={[styles.authSegmentLabel,!selected&&{backgroundColor:'transparent',color:'white'}]}>{t(mode==='register'?'completeRegistration':'signIn')}</Text>
              </Pressable>;
            })}
          </View>}
        </View>
      : <View style={styles.header}><BrandEmblem size={36}/><Text numberOfLines={1} style={styles.brand}>{role === 'driver' ? 'Yamu Driver' : 'Yamu'}</Text>{access==='ready'&&<Pressable accessibilityRole="button" accessibilityLabel={t('account')} onPress={()=>setAccount(true)} style={{width:42,height:42,backgroundColor:'rgba(255,255,255,0.16)',borderRadius:14,alignItems:'center',justifyContent:'center'}}><Icon name="user" size={20} color="white"/></Pressable>}</View>}
    <ScrollView ref={scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
      {!auth ? <Text style={styles.body}>{screenText('uiSetUpTheApiAndSignIn')}</Text> : access === 'checking' || access === 'clearing' ?
        <YamuLoader label={access === 'checking' ? screenText('uiCheckingYourSession') : screenText('uiSigningOut')}/>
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
        <Text accessibilityRole="header" style={styles.title}>{screenText('uiWelcomeBack')}</Text>
        <Text style={styles.body}>{label ? screenText('uiUnlockToContinueYourRide') : screenText('uiBiometricsUnavailableSignInWithYourPassword')}</Text>
        {!!notice && <Text accessibilityRole="alert" style={styles.error}>{notice}</Text>}
        {label && <Button disabled={busy} label={'Unlock with ' + label} onPress={() => void biometric('unlock')} />}
        <Button secondary disabled={busy} label={screenText('uiUsePasswordInstead')} onPress={usePassword} />
      </View> : access === 'offer' ? <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>Use {label} next time?</Text>
        <Text style={styles.body}>Unlock on this phone after restarting or after a minute away. Anyone enrolled on this phone can unlock your account.</Text>
        {!!notice && <Text accessibilityRole="alert" style={styles.error}>{notice}</Text>}
        <Button disabled={busy} label={'Enable ' + label} onPress={() => void biometric('enable')} />
        <Button secondary disabled={busy} label={screenText('uiNotNow')} onPress={() => void biometric('skip')} />
      </View> : access === 'clearFailed' ? <View style={styles.card}>
        <Text accessibilityRole="alert" style={styles.error}>{screenText('uiCouldNotConfirmSignOutTryAgain')}</Text>
        <Button label={screenText('uiRetrySignOut')} onPress={() => void signOut()} />
      </View> : access === 'retry' ? <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>{screenText('uiReconnecting')}</Text>
        <Text style={styles.body}>{screenText('uiWeLlCheckYourSessionAgainAutomatically')}</Text>
        <Button label={screenText('uiRetryNow')} onPress={() => void restore()} />
        <Button secondary label={t('signOut')} onPress={() => void signOut()} />
      </View> : access === 'ready' ? <>
        <View style={{display:!section&&!account?'flex':'none',gap:14}}>{children}</View>
        {account&&<Reveal key="profile" duration={220}><Text style={styles.title}>{t('account')}</Text><MobileProfile/><Safety/><PrivacyRequests/>{languagePicker}<Referrals/><View style={styles.card}><RideAlerts role={role}/>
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
          {section==='rides'?<HistoryList onRebook={draft=>{if(onRebook?.(draft)){setSection(undefined);scroll.current?.scrollTo({y:0,animated:false});}}}/>:<PlacesTab choose={selection=>{if(onChoosePlace?.(selection)){setSection(undefined);scroll.current?.scrollTo({y:0,animated:false});}}}/>}
        </Reveal>}
      </> : authMode==='passkey' ? <>
        <Reveal duration={230}><View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>{t('usePasskey')}</Text>
          {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <Button icon="shield" disabled={busy} label={t(busy?'signingIn':'continue')} onPress={()=>void signInWithPasskey()}/>
        </View></Reveal>
        {languagePicker}
      </> : authMode==='code'||authMode==='register' ? <View style={{width:'100%',maxWidth:440,alignSelf:'center',gap:12}}><PhoneAccess key={authMode} role={role} register={authMode==='register'} error={error} busy={busy} recover={authMode==='code'} verify={authMode==='register'?verifyEmailRegistration:verifyRecovery} emailRegistration={authMode==='register'} onUsePassword={authMode==='code'?()=>{setAuthMode('email');setPassword('');setShowPassword(false);}:undefined} onUsePasskey={authMode==='code'&&supportsPasskeys()?()=>setAuthMode('passkey'):undefined} onSwitchToRegister={authMode==='code'?()=>setAuthMode('register'):undefined}/>{languagePicker}</View> : <View style={{width:'100%',maxWidth:440,alignSelf:'center',gap:12}}>
        <Reveal duration={230}><View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>{t('signIn')}</Text>
          <Text style={styles.body}>{t('email')}</Text>
          <TextInput accessibilityLabel={t('email')} placeholder="name@example.com" placeholderTextColor={palette['ink-secondary']} autoCapitalize="none" autoComplete="email" autoCorrect={false} keyboardType="email-address" style={styles.input} value={email} onChangeText={setEmail} />
          <Text style={styles.body}>{t('password')}</Text>
          <View style={styles.passwordRow}>
            <TextInput accessibilityLabel={t('password')} placeholder="••••••••" placeholderTextColor={palette['ink-secondary']} autoComplete="current-password"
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
          <Pressable accessibilityRole="button" disabled={busy} onPress={()=>{setAuthMode('code');setPassword('');setShowPassword(false);}} style={{minHeight:44,alignItems:'center',justifyContent:'center'}}><Text style={[styles.authLink]}>{t('emailCodeSignIn')}</Text></Pressable>
          {supportsPasskeys()&&<Button secondary icon="shield" disabled={busy} label={t('usePasskey')} onPress={()=>setAuthMode('passkey')}/>}
        </View></Reveal>
        {languagePicker}
      </View>}
    </ScrollView>
    {access==='ready'&&<SafeAreaView edges={['bottom']} style={{backgroundColor:palette['bg-surface'],borderTopWidth:1,borderColor:'rgba(15,61,62,0.09)',shadowColor:'#0B3F36',shadowOffset:{width:0,height:-4},shadowOpacity:0.06,shadowRadius:12,elevation:8}}>
      <View style={{flexDirection:'row',paddingHorizontal:10,paddingVertical:7,gap:6,width:'100%',maxWidth:520,alignSelf:'center'}}>
        {([['home','ride','navigation'], ['rides','activity','receipt'], ['places','places','mapPin'], ['account','account','user']] as const).map(([item,label,icon])=>{
          const selected=item==='home'&&!section&&!account||item===section||item==='account'&&account;
          const color=selected?palette['brand-primary']:palette['ink-secondary'];
          return <Pressable key={item} accessibilityRole="tab" accessibilityState={{selected}} accessibilityLabel={t(label)} onPress={()=>{
            setAccount(item==='account');
            setSection(item==='home'||item==='account'?undefined:item);
            scroll.current?.scrollTo({y:0,animated:false});
          }} style={{flex:1,minHeight:50,borderRadius:18,backgroundColor:selected?palette['brand-accent-soft']:'transparent',transform:[{translateY:selected?-1:0}],alignItems:'center',justifyContent:'center',paddingHorizontal:4,paddingVertical:5,gap:3}}>
            <Icon name={icon} size={19} color={color}/><Text numberOfLines={1} style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color,textAlign:'center'}}>{t(label)}</Text>
          </Pressable>;
        })}
      </View>
    </SafeAreaView>}
    {hidden && <View style={[StyleSheet.absoluteFill, {backgroundColor: colors.teal}]} />}
  </KeyboardAvoidingView></SafeAreaView></SafeAreaProvider>;
}
