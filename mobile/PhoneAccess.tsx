import {languages,localized as screenText,useLanguage,type Message} from './Language';
import {sendEmailCode} from './emailAccess';
import {useEffect,useRef,useState} from 'react';
import {AppState,Pressable,Text,TextInput,View} from 'react-native';
import Svg,{Circle,Path,Rect} from 'react-native-svg';
import {auth} from './client';
import {BrandEmblem,Icon,Reveal} from './Design';
import {styles} from './Ui';

let ClipboardMod: { getStringAsync?: () => Promise<string>; setStringAsync?: (text: string) => Promise<boolean> } | null = null;
try { ClipboardMod = require('expo-clipboard'); } catch { ClipboardMod = null; }

function extractOtp(raw: string, len: number): string {
  const spaced = raw.match(/\b(\d{3})[\s-](\d{3})\b/);
  if (spaced) return (spaced[1] + spaced[2]).slice(0, len);
  const exact = raw.match(new RegExp(`\\b(\\d{${len}})\\b`));
  if (exact) return exact[1];
  const digits = raw.replace(/\D/g, '');
  return digits.length === len ? digits : '';
}

function formatLkDisplay(e164: string): string {
  const m = e164.match(/^\+94(\d{2})(\d{3})(\d{4})$/);
  return m ? `(+94) ${m[1]} ${m[2]} ${m[3]}` : e164;
}

function SriLankaFlag() {
  return (
    <Svg width={28} height={19} viewBox="0 0 28 19" accessible={false}>
      <Rect x={0} y={0} width={28} height={19} rx={2.5} fill="#FFB82E"/>
      <Rect x={1.4} y={1.4} width={4.2} height={16.2} rx={0.5} fill="#0B3F36"/>
      <Rect x={5.9} y={1.4} width={4.2} height={16.2} rx={0.5} fill="#EA580C"/>
      <Rect x={11.3} y={1.4} width={15.3} height={16.2} rx={0.8} fill="#881337"/>
      <Path d="M15.2 12.6c1.2-2.4 3.4-4 6.2-4.2l1 1.6c-.8.7-1.4 1.8-1.5 3h-5.7z" fill="#FFB82E"/>
      <Circle cx={15.6} cy={6.8} r={1.2} fill="#FFB82E"/>
      <Circle cx={12.9} cy={3.1} r={0.7} fill="#FFB82E"/>
      <Circle cx={25.0} cy={3.1} r={0.7} fill="#FFB82E"/>
      <Circle cx={12.9} cy={15.9} r={0.7} fill="#FFB82E"/>
      <Circle cx={25.0} cy={15.9} r={0.7} fill="#FFB82E"/>
    </Svg>
  );
}

const copy = {
  yourNumber: {
    en: 'Your number',
    si: 'ඔබේ අංකය',
    ta: 'உங்கள் எண்',
  },
  codeHintPhone: {
    en: 'We will send a verification code to this number',
    si: 'අපි මෙම අංකයට තහවුරු කිරීමේ කේතයක් එවන්නෙමු',
    ta: 'இந்த எண்ணிற்கு சரிபார்ப்புக் குறியீட்டை அனுப்புவோம்',
  },
  phonePlaceholder: {
    en: 'Your number',
    si: 'ඔබේ අංකය',
    ta: 'உங்கள் எண்',
  },
  verifyTitle: {
    en: 'Enter verification code',
    si: 'තහවුරු කිරීමේ කේතය',
    ta: 'சரிபார்ப்புக் குறியீட்டை உள்ளிடவும்',
  },
  sentTo: {
    en: 'We sent a 6-digit code to',
    si: 'ඉලක්කම් 6 කේතය යවන ලදී:',
    ta: '6 இலக்கக் குறியீடு அனுப்பப்பட்டது:',
  },
  addDetailsTitle: {
    en: 'Add your details',
    si: 'ඔබේ විස්තර එක් කරන්න',
    ta: 'உங்கள் விவரங்களைச் சேர்க்கவும்',
  },
  addDetailsLead: {
    en: 'You are just one step away from creating your new Yamu account, How should we address you?',
    si: 'ඔබේ නව Yamu ගිණුම සෑදීමට තව එක් පියවරක් පමණයි. අපි ඔබව ආමන්ත්‍රණය කළ යුත්තේ කෙසේද?',
    ta: 'உங்கள் புதிய Yamu கணக்கை உருவாக்க இன்னும் ஒரு படி மட்டுமே உள்ளது. உங்களை எவ்வாறு அழைக்கலாம்?',
  },
  firstName: {
    en: 'First Name',
    si: 'මුල් නම',
    ta: 'முதல் பெயர்',
  },
  lastName: {
    en: 'Last Name',
    si: 'අවසන් නම',
    ta: 'கடைசிப் பெயர்',
  },
  emailOptional: {
    en: 'E-mail (Optional)',
    si: 'විද්‍යුත් තැපෑල (විකල්ප)',
    ta: 'மின்னஞ்சல் (விருப்பம்)',
  },
  phoneOptional: {
    en: 'Mobile number (Optional)',
    si: 'ජංගම අංකය (විකල්ප)',
    ta: 'கைபேசி எண் (விருப்பம்)',
  },
  invalidOptionalEmail: {
    en: 'Enter a valid email address or leave it blank.',
    si: 'වලංගු විද්‍යුත් තැපෑලක් ඇතුළත් කරන්න හෝ හිස්ව තබන්න.',
    ta: 'சரியான மின்னஞ்சலை உள்ளிடவும் அல்லது காலியாக விடவும்.',
  },
  useEmailLink: {
    en: 'Use email instead',
    si: 'විද්‍යුත් තැපෑල භාවිත කරන්න',
    ta: 'மின்னஞ்சலைப் பயன்படுத்துக',
  },
  usePhoneLink: {
    en: 'Use +94 mobile instead',
    si: '+94 ජංගම අංකය භාවිත කරන්න',
    ta: '+94 கைபேசி எண்ணைப் பயன்படுத்துக',
  },
  newToYamu: {
    en: 'New to Yamu?',
    si: 'Yamu වෙත අලුත්ද?',
    ta: 'Yamu க்கு புதியவரா?',
  },
  alreadyHaveAccount: {
    en: 'Already have an account?',
    si: 'දැනටමත් ගිණුමක් තිබේද?',
    ta: 'ஏற்கனவே கணக்கு உள்ளதா?',
  },
} as const;

export function PhoneAccess({
  register,
  busy,
  error,
  verify,
  changeNumber=false,
  recover=false,
  emailRegistration=false,
  role='rider',
  onUsePassword,
  onUsePasskey,
  onSwitchToRegister,
  onSwitchToSignIn,
  onOpenLanguage,
  onSessionCreated,
}:{
  register:boolean;
  busy:boolean;
  error:string;
  verify?:(phone:string,code:string,name?:string)=>Promise<void>;
  changeNumber?:boolean;
  recover?:boolean;
  emailRegistration?:boolean;
  role?:'rider'|'driver';
  onUsePassword?:()=>void;
  onUsePasskey?:()=>void;
  onSwitchToRegister?:()=>void;
  onSwitchToSignIn?:()=>void;
  onOpenLanguage?:()=>void;
  onSessionCreated?:()=>void;
}){
  const {t,language}=useLanguage();
  const [smsAvailable,setSmsAvailable]=useState(false);
  const [useSms,setUseSms]=useState(false);
  const userPickedMethod=useRef(false);
  const [smsError,setSmsError]=useState('');
  const [email,setEmail]=useState('');
  const [number,setNumber]=useState('');
  const [phone,setPhone]=useState('');
  const [firstName,setFirstName]=useState('');
  const [lastName,setLastName]=useState('');
  const [optionalEmail,setOptionalEmail]=useState('');
  const [optionalPhone,setOptionalPhone]=useState('');
  const [code,setCode]=useState('');
  const [showProfile,setShowProfile]=useState(false);
  const [channel,setChannel]=useState<'sms'|'whatsapp'>('sms');
  const [updated,setUpdated]=useState(false);
  const [changeError,setChangeError]=useState(false);
  const [sendErrorKey,setSendErrorKey]=useState<Message>();
  const [sending,setSending]=useState(false);
  const [until,setUntil]=useState(0);
  const [seconds,setSeconds]=useState(0);
  const [clipNotice,setClipNotice]=useState('');
  const [focusedField,setFocusedField]=useState<string>('');
  const lastAutoPasted=useRef('');
  const pending=useRef(false);
  const codeInputRef=useRef<TextInput>(null);
  const local=number.replace(/^0/,'');
  const emailFlow=(recover||emailRegistration)&&!useSms;
  const valid=!emailFlow?/^7[0-9]{8}$/.test(local):/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const fullName=[firstName.trim(),lastName.trim()].filter(Boolean).join(' ');
  const optionalEmailTrim=optionalEmail.trim();
  const optionalEmailValid=emailFlow||!optionalEmailTrim||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(optionalEmailTrim);
  const detailsValid=firstName.trim().length>=1&&fullName.length>=2&&optionalEmailValid;
  const disabled=busy||sending;
  const codeLength=6;
  const apiBase=(process.env.EXPO_PUBLIC_API_URL??'').replace(/\/$/,'');

  useEffect(()=>{
    if(changeNumber||!apiBase)return;
    let live=true;
    fetch(`${apiBase}/v1/auth/sms/config`).then(r=>r.ok?r.json():null).then((d:{enabled?:boolean}|null)=>{
      if(live&&d?.enabled){
        setSmsAvailable(true);
        if(!userPickedMethod.current){
          setUseSms(true);
        }
      }
    }).catch(()=>{});
    return()=>{live=false;};
  },[changeNumber,apiBase]);

  useEffect(()=>{
    if(!until)return;
    function update(){setSeconds(Math.max(0,Math.ceil((until-Date.now())/1000)));}
    update();
    const timer=setInterval(update,1000);
    return()=>clearInterval(timer);
  },[until]);

  useEffect(()=>{
    if(!phone||showProfile||updated)return;
    const timer=setTimeout(()=>codeInputRef.current?.focus(),160);
    return()=>clearTimeout(timer);
  },[phone,showProfile,updated]);

  function handleCodeChange(raw:string){
    const extracted=extractOtp(raw,codeLength);
    const digits=extracted||raw.replace(/\D/g,'').slice(0,codeLength);
    setCode(digits);
    if(clipNotice)setClipNotice('');
  }

  async function pasteFromClipboard(manual:boolean){
    if(!ClipboardMod?.getStringAsync)return;
    try{
      const text=await ClipboardMod.getStringAsync();
      const otp=extractOtp(text||'',codeLength);
      if(otp&&otp.length===codeLength){
        if(!manual&&otp===lastAutoPasted.current)return;
        lastAutoPasted.current=otp;
        setCode(otp);
        setClipNotice(manual?screenText('uiCodePasted'):screenText('uiCodeAutoPastedFromClipboard'));
      }else if(manual){
        setClipNotice('No 6-digit code found in clipboard');
      }
    }catch{
      if(manual)setClipNotice(screenText('uiClipboardUnavailable'));
    }
  }

  useEffect(()=>{
    if(!phone||showProfile||updated)return;
    const sub=AppState.addEventListener('change',state=>{
      if(state==='active')void pasteFromClipboard(false);
    });
    return()=>sub.remove();
  },[phone,showProfile,updated]);

  async function send(){
    if(!auth||pending.current||busy||seconds>0||!valid)return;
    pending.current=true;setSending(true);setSendErrorKey(undefined);setSmsError('');
    try{
      const destination=emailFlow?email.trim().toLowerCase():'+94'+local;
      if(useSms&&apiBase){
        const res=await fetch(`${apiBase}/v1/auth/sms/send`,{
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({phone:destination,role,...(fullName.length>=2?{name:fullName}:{})}),
        });
        const body=await res.json().catch(()=>({})) as {message?:string};
        if(!res.ok){setSmsError(language==='en'&&body.message||screenText('uiCouldNotSendSmsCode'));return;}
        setPhone(destination);setCode('');setShowProfile(false);setSeconds(60);setUntil(Date.now()+60000);
        return;
      }
      const {error:sendErr}=emailFlow
        ? await sendEmailCode(auth.auth,destination,emailRegistration)
        : changeNumber
          ? await auth.auth.updateUser({phone:destination})
          : await auth.auth.signInWithOtp({phone:destination,options:{channel,shouldCreateUser:register}});
      if(sendErr){
        const errCode=typeof (sendErr as {code?:string}).code==='string'?(sendErr as {code?:string}).code:'';
        const errStatus=(sendErr as {status?:number}).status;
        if(emailFlow&&!emailRegistration&&(errCode==='otp_disabled'||/signups not allowed/i.test(sendErr.message||''))){
          setSendErrorKey('emailAccountNotFound');
        }else if(emailFlow&&(errStatus===429||errCode==='over_email_send_rate_limit')){
          setSendErrorKey('emailRateLimited');
        }else{
          setSendErrorKey(emailFlow?'emailDeliveryError':'phoneDeliveryError');
        }
        return;
      }
      setPhone(destination);setCode('');setShowProfile(false);setSeconds(60);setUntil(Date.now()+60000);
    }catch{setSendErrorKey(emailFlow?'emailDeliveryError':'phoneDeliveryError');}
    finally{pending.current=false;setSending(false);}
  }

  async function confirm(){
    const submittedName = register ? fullName : undefined;
    if(useSms&&apiBase&&auth){
      if(pending.current)return;
      pending.current=true;setSending(true);setSmsError('');
      try{
        const res=await fetch(`${apiBase}/v1/auth/sms/verify`,{
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({phone,code,role,...(submittedName&&submittedName.length>=2?{name:submittedName}:{})}),
        });
        const body=await res.json().catch(()=>({})) as {tokenHash?:string;message?:string};
        if(!res.ok||!body.tokenHash){setSmsError(language==='en'&&body.message||screenText('uiIncorrectSmsCode'));return;}
        const {error:otpErr}=await auth.auth.verifyOtp({token_hash:body.tokenHash,type:'magiclink'});
        if(otpErr){setSmsError(language==='en'&&otpErr.message||screenText('uiCouldNotSignInWithSmsCode'));return;}
        if(optionalEmailTrim&&optionalEmailValid){
          void auth.auth.updateUser({data:{contact_email:optionalEmailTrim}}).catch(()=>{});
        }
        onSessionCreated?.();
      }catch{setSmsError(screenText('uiCouldNotVerifySmsCodeTryAgain'));}
      finally{pending.current=false;setSending(false);}
      return;
    }
    if(!changeNumber){
      await verify?.(phone,code,submittedName);
      return;
    }
    if(!auth||pending.current)return;
    pending.current=true;setSending(true);setChangeError(false);
    try{
      const {error:changeErr}=await auth.auth.verifyOtp({phone,token:code,type:'phone_change'});
      if(changeErr)throw changeErr;
      setUpdated(true);
    }catch{setChangeError(true);}
    finally{pending.current=false;setSending(false);}
  }

  const brandMark = !changeNumber ? (
    <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
      <BrandEmblem size={28}/>
      <Text style={{fontFamily:'Fraunces_800ExtraBold',fontSize:18,color:'#0B3F36',letterSpacing:-0.3}}>{role==='driver'?'Yamu Driver':'Yamu'}</Text>
    </View>
  ) : null;

  const languagePill = onOpenLanguage && !changeNumber ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('language')+': '+languages[language]}
      onPress={onOpenLanguage}
      style={({pressed})=>({
        flexDirection:'row',
        alignItems:'center',
        gap:5,
        paddingHorizontal:16,
        paddingVertical:8,
        borderRadius:999,
        borderWidth:1.2,
        borderColor:'#0B3F36',
        backgroundColor:'#FFFFFF',
        opacity:pressed?0.72:1,
      })}
    >
      <Text style={{fontSize:13.5,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}}>{languages[language]}</Text>
      <Text style={{fontSize:10,color:'#546E68',marginTop:1}}>▾</Text>
    </Pressable>
  ) : null;

  const canSend = !disabled && seconds === 0 && valid;
  const canContinueOtp = !disabled && code.length === codeLength;
  const canFinishDetails = !disabled && detailsValid;

  const containerStyle = changeNumber
    ? [styles.card, { gap: 14 }]
    : { backgroundColor: '#FBF9F4', flex: 1, paddingHorizontal: 4, paddingTop: 6, gap: 16 };

  return <Reveal duration={200}><View style={containerStyle}>
    {showProfile ? (
      <View style={{flex:1,justifyContent:'space-between',minHeight:460,gap:20}}>
        <View style={{gap:16}}>
          <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10}}>
            <View style={{flexDirection:'row',alignItems:'center',gap:10,flex:1,minWidth:0}}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('back')}
                disabled={disabled}
                onPress={()=>{setShowProfile(false);setSmsError('');}}
                style={({pressed})=>({width:38,height:38,borderRadius:19,backgroundColor:'#F3EFE4',borderWidth:1,borderColor:'#E4DEC9',alignItems:'center',justifyContent:'center',opacity:pressed||disabled?0.6:1})}
              >
                <View style={{transform:[{rotate:'180deg'}]}}><Icon name="arrow" size={18} color="#0B3F36"/></View>
              </Pressable>
              {brandMark}
            </View>
            {languagePill}
          </View>
          <Text accessibilityRole="header" style={{fontFamily:'Fraunces_800ExtraBold',fontSize:24,color:'#0B3F36',letterSpacing:-0.4}}>{copy.addDetailsTitle[language]}</Text>
          <Text style={{fontFamily:'PlusJakartaSans_500Medium',fontSize:15.5,lineHeight:23,color:'#102A26'}}>{copy.addDetailsLead[language]}</Text>
          <View style={{flexDirection:'row',gap:10}}>
            <TextInput
              style={{
                flex:1,
                height:50,
                borderRadius:12,
                borderWidth:focusedField==='first'?1.8:1.2,
                borderColor:focusedField==='first'?'#0B3F36':'#D5CCB6',
                backgroundColor:'#FFFFFF',
                paddingHorizontal:14,
                fontSize:15,
                fontFamily:'PlusJakartaSans_400Regular',
                color:'#102A26',
              }}
              accessibilityLabel={copy.firstName[language]}
              placeholder={copy.firstName[language]}
              placeholderTextColor="#7C948E"
              value={firstName}
              onChangeText={setFirstName}
              onFocus={()=>setFocusedField('first')}
              onBlur={()=>setFocusedField('')}
              autoComplete="given-name"
              autoCapitalize="words"
              maxLength={50}
              editable={!disabled}
            />
            <TextInput
              style={{
                flex:1,
                height:50,
                borderRadius:12,
                borderWidth:focusedField==='last'?1.8:1.2,
                borderColor:focusedField==='last'?'#0B3F36':'#D5CCB6',
                backgroundColor:'#FFFFFF',
                paddingHorizontal:14,
                fontSize:15,
                fontFamily:'PlusJakartaSans_400Regular',
                color:'#102A26',
              }}
              accessibilityLabel={copy.lastName[language]}
              placeholder={copy.lastName[language]}
              placeholderTextColor="#7C948E"
              value={lastName}
              onChangeText={setLastName}
              onFocus={()=>setFocusedField('last')}
              onBlur={()=>setFocusedField('')}
              autoComplete="family-name"
              autoCapitalize="words"
              maxLength={50}
              editable={!disabled}
            />
          </View>
          {!emailFlow ? (
            <View style={{gap:4}}>
              <TextInput
                style={{
                  height:50,
                  borderRadius:12,
                  borderWidth:focusedField==='optEmail'?1.8:1.2,
                  borderColor:focusedField==='optEmail'?'#0B3F36':!optionalEmailValid?'#DC2626':'#D5CCB6',
                  backgroundColor:'#FFFFFF',
                  paddingHorizontal:14,
                  fontSize:15,
                  fontFamily:'PlusJakartaSans_400Regular',
                  color:'#102A26',
                }}
                accessibilityLabel={copy.emailOptional[language]}
                placeholder={copy.emailOptional[language]}
                placeholderTextColor="#7C948E"
                value={optionalEmail}
                onChangeText={setOptionalEmail}
                onFocus={()=>setFocusedField('optEmail')}
                onBlur={()=>setFocusedField('')}
                autoComplete="email"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={120}
                editable={!disabled}
              />
              {!optionalEmailValid&&<Text style={[styles.error,{fontSize:12.5}]}>{copy.invalidOptionalEmail[language]}</Text>}
            </View>
          ) : (
            <View style={{flexDirection:'row',alignItems:'center',gap:8,height:50,paddingHorizontal:14,borderRadius:12,borderWidth:focusedField==='optPhone'?1.8:1.2,borderColor:focusedField==='optPhone'?'#0B3F36':'#D5CCB6',backgroundColor:'#FFFFFF'}}>
              <SriLankaFlag/>
              <Text style={{fontSize:15,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}}>(+94)</Text>
              <TextInput
                style={{flex:1,fontSize:15,fontFamily:'PlusJakartaSans_400Regular',color:'#102A26',paddingVertical:8}}
                accessibilityLabel={copy.phoneOptional[language]}
                placeholder={copy.phoneOptional[language]}
                placeholderTextColor="#7C948E"
                value={optionalPhone}
                onChangeText={v=>setOptionalPhone(v.replace(/\D/g,'').slice(0,10))}
                onFocus={()=>setFocusedField('optPhone')}
                onBlur={()=>setFocusedField('')}
                keyboardType="phone-pad"
                autoComplete="tel-national"
                editable={!disabled}
              />
            </View>
          )}
          {(changeError||sendErrorKey||!!smsError||!!error)&&<View style={{paddingHorizontal:12,paddingVertical:10,borderRadius:10,backgroundColor:'#FEF2F2',borderWidth:1,borderColor:'#FECACA'}}>
            <Text style={[styles.error,{fontSize:13}]} accessibilityRole="alert">{changeError?t('phoneCodeError'):sendErrorKey?t(sendErrorKey):smsError||error}</Text>
          </View>}
        </View>

        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'flex-end',paddingBottom:8}}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('completeRegistration')}
            accessibilityState={{disabled:!canFinishDetails}}
            disabled={!canFinishDetails}
            onPress={()=>void confirm()}
            style={({pressed})=>({
              minHeight:48,
              paddingHorizontal:24,
              borderRadius:999,
              flexDirection:'row',
              alignItems:'center',
              justifyContent:'center',
              gap:8,
              backgroundColor:canFinishDetails?'#FFB82E':'#F5E2B3',
              transform:[{scale:pressed&&canFinishDetails?0.97:1}],
            })}
          >
            <Text style={{fontSize:15.5,fontFamily:'PlusJakartaSans_700Bold',color:canFinishDetails?'#0B3F36':'#8A7C58'}}>
              {disabled?screenText('uiSending'):t('next')}
            </Text>
            <Icon name="arrow" size={17} color={canFinishDetails?'#0B3F36':'#8A7C58'}/>
          </Pressable>
        </View>
      </View>
    ) : updated ? (
      <View style={{flexDirection:'row',alignItems:'center',gap:10,paddingVertical:6}}>
        <View style={{width:36,height:36,borderRadius:18,backgroundColor:'#E6F4EE',alignItems:'center',justifyContent:'center'}}>
          <Icon name="check" size={18} color="#0E9F6E"/>
        </View>
        <Text accessibilityLiveRegion="polite" style={[styles.body,{flex:1,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}]}>{t('mobileUpdated')}</Text>
      </View>
    ) : phone ? (
      <>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10}}>
          <View style={{flexDirection:'row',alignItems:'center',gap:10,flex:1,minWidth:0}}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(emailFlow?'back':'phoneEdit')}
              disabled={disabled}
              onPress={()=>{setPhone('');setCode('');setSendErrorKey(undefined);setSmsError('');}}
              style={({pressed})=>({width:38,height:38,borderRadius:19,backgroundColor:'#F3EFE4',borderWidth:1,borderColor:'#E4DEC9',alignItems:'center',justifyContent:'center',opacity:pressed||disabled?0.6:1})}
            >
              <View style={{transform:[{rotate:'180deg'}]}}><Icon name="arrow" size={18} color="#0B3F36"/></View>
            </Pressable>
            {brandMark}
          </View>
          {languagePill}
        </View>
        <Text accessibilityRole="header" style={{fontFamily:'Fraunces_800ExtraBold',fontSize:23,color:'#0B3F36',letterSpacing:-0.4}}>{copy.verifyTitle[language]}</Text>
        <View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:6}}>
          <Text style={styles.muted}>{copy.sentTo[language]}</Text>
          <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}]}>{emailFlow?phone:formatLkDisplay(phone)}</Text>
          <Pressable accessibilityRole="button" disabled={disabled} onPress={()=>{setPhone('');setCode('');setSendErrorKey(undefined);setSmsError('');}} hitSlop={8}>
            <Text style={{fontSize:13.5,fontFamily:'PlusJakartaSans_700Bold',color:'#145C4F',textDecorationLine:'underline'}}>{t(emailFlow?'back':'phoneEdit')}</Text>
          </Pressable>
        </View>
        <View style={{position:'relative',height:56}}>
          <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{flexDirection:'row',gap:8,height:56}}>
            {Array.from({length:codeLength},(_,i)=>{
              const active=i===Math.min(code.length,codeLength-1);
              const filled=i<code.length;
              return <View key={i} style={{flex:1,height:56,alignItems:'center',justifyContent:'center',borderRadius:12,borderWidth:active?2:1.2,borderColor:active?'#0B3F36':filled?'#FFB82E':'#D5CCB6',backgroundColor:active?'#F3FAF7':'#FFFFFF'}}>
                <Text style={{fontSize:22,fontFamily:'JetBrainsMono_700Bold',color:filled?'#0B3F36':'#C9BFA8'}}>{code[i]??'•'}</Text>
              </View>;
            })}
          </View>
          <TextInput ref={codeInputRef} value={code} onChangeText={handleCodeChange} maxLength={32}
            keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" importantForAutofill="yes"
            autoCorrect={false} spellCheck={false} caretHidden selectionColor="transparent" contextMenuHidden={false}
            accessibilityLabel={t(emailFlow?'recoveryCode':'phoneCode')} editable={!disabled}
            style={{position:'absolute',top:0,left:0,right:0,bottom:0,opacity:0.015,fontSize:1}}/>
        </View>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:8}}>
          <Text style={[styles.muted,{flex:1,minWidth:120,fontSize:12.5}]}>{clipNotice||t('otpPasteHint')}</Text>
          <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
            <Pressable accessibilityRole="button" disabled={disabled} onPress={()=>void pasteFromClipboard(true)}
              style={({pressed})=>({paddingHorizontal:12,paddingVertical:6,borderRadius:99,backgroundColor:'#E6F4EE',borderWidth:1,borderColor:'#A7DFC6',opacity:pressed||disabled?0.65:1})}>
              <Text style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}}>{screenText('uiPasteCode')}</Text>
            </Pressable>
            {code.length>0&&<Pressable accessibilityRole="button" disabled={disabled} onPress={()=>{setCode('');setClipNotice('');codeInputRef.current?.focus();}} hitSlop={8}>
              <Text style={[styles.authLink,{fontSize:13}]}>{t('clearCode')}</Text>
            </Pressable>}
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(register?'next':'phoneVerify')}
          accessibilityState={{disabled:!canContinueOtp}}
          disabled={!canContinueOtp}
          onPress={()=>{if(register){setSmsError('');setShowProfile(true);}else void confirm();}}
          style={({pressed})=>({
            width:'100%',
            height:52,
            borderRadius:12,
            backgroundColor:canContinueOtp?'#FFB82E':'#F5E2B3',
            alignItems:'center',
            justifyContent:'center',
            position:'relative',
            transform:[{scale:pressed&&canContinueOtp?0.985:1}],
          })}
        >
          <Text style={{fontSize:15.5,fontFamily:'PlusJakartaSans_700Bold',color:canContinueOtp?'#0B3F36':'#8A7C58'}}>
            {disabled?screenText('uiSending'):register?t('next'):t('phoneVerify')}
          </Text>
          <View style={{position:'absolute',right:18}}>
            <Icon name="arrow" size={18} color={canContinueOtp?'#0B3F36':'#8A7C58'}/>
          </View>
        </Pressable>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10}}>
          <Pressable accessibilityRole="button" disabled={disabled||seconds>0} onPress={()=>void send()}
            style={({pressed})=>({paddingHorizontal:14,paddingVertical:10,borderRadius:999,borderWidth:1,borderColor:'#D5CCB6',backgroundColor:'#FFFFFF',opacity:disabled||seconds>0?0.5:pressed?0.75:1})}>
            <Text style={{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}}>{seconds?`${t('phoneResend')} (${seconds}s)`:t('phoneResend')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={disabled} onPress={()=>{setPhone('');setCode('');setSendErrorKey(undefined);setSmsError('');}} hitSlop={8}>
            <Text style={{fontSize:13.5,fontFamily:'PlusJakartaSans_700Bold',color:'#546E68'}}>{t(emailFlow?'back':'phoneEdit')}</Text>
          </Pressable>
        </View>
      </>
    ) : (
      <>
        {!changeNumber && (
          <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10}}>
            {brandMark}
            {languagePill}
          </View>
        )}
        <Text accessibilityRole="header" numberOfLines={1} style={{fontFamily:'Fraunces_800ExtraBold',fontSize:26,color:'#0B3F36',letterSpacing:-0.5,marginTop:changeNumber?0:4}}>
          {changeNumber?t('changeMobile'):!emailFlow?copy.yourNumber[language]:t(emailRegistration?'completeRegistration':'signIn')}
        </Text>
        <Text style={{fontSize:15,lineHeight:22,color:'#546E68',fontFamily:'PlusJakartaSans_400Regular',marginTop:-4}}>
          {!emailFlow?copy.codeHintPhone[language]:t(emailRegistration?'emailRegistrationHint':'emailCodeHint')}
        </Text>
        {emailFlow ? (
          <TextInput
            style={{
              height:54,
              borderRadius:12,
              borderWidth:focusedField==='email'?1.8:1.3,
              borderColor:focusedField==='email'?'#0B3F36':'#D5CCB6',
              backgroundColor:'#FFFFFF',
              paddingHorizontal:14,
              fontSize:16,
              fontFamily:'PlusJakartaSans_400Regular',
              color:'#102A26',
            }}
            accessibilityLabel={t('email')}
            placeholder="name@example.com"
            placeholderTextColor="#7C948E"
            autoComplete="email"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            value={email}
            onFocus={()=>setFocusedField('email')}
            onBlur={()=>setFocusedField('')}
            onChangeText={v=>{userPickedMethod.current=true;setEmail(v);if(sendErrorKey)setSendErrorKey(undefined);}}
            editable={!disabled}
          />
        ) : (
          <>
            <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
              <View style={{height:54,paddingHorizontal:12,borderRadius:12,borderWidth:1.2,borderColor:'#D5CCB6',backgroundColor:'#FFFFFF',flexDirection:'row',alignItems:'center',gap:6}}>
                <SriLankaFlag/>
                <Text style={{fontSize:12,color:'#546E68'}}>▾</Text>
              </View>
              <View style={{flex:1,height:54,borderRadius:12,borderWidth:focusedField==='phone'?2:1.5,borderColor:'#0B3F36',backgroundColor:'#FFFFFF',flexDirection:'row',alignItems:'center',paddingHorizontal:14,gap:8}}>
                <Text style={{fontSize:17,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}}>(+94)</Text>
                <TextInput
                  style={{flex:1,fontSize:17,fontFamily:'PlusJakartaSans_400Regular',color:'#102A26',paddingVertical:10}}
                  accessibilityLabel={t('phoneNumber')}
                  placeholder={copy.phonePlaceholder[language]}
                  placeholderTextColor="#7C948E"
                  keyboardType="phone-pad"
                  autoComplete="tel-national"
                  value={number}
                  onFocus={()=>setFocusedField('phone')}
                  onBlur={()=>setFocusedField('')}
                  onChangeText={value=>{setNumber(value.replace(/\D/g,'').slice(0,10));if(smsError)setSmsError('');if(sendErrorKey)setSendErrorKey(undefined);}}
                  editable={!disabled}
                />
              </View>
            </View>
            {!changeNumber&&!useSms&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
              {(['sms','whatsapp'] as const).map(option=><Pressable key={option} accessibilityRole="radio" accessibilityState={{checked:channel===option}} disabled={disabled} onPress={()=>setChannel(option)}
                style={{paddingHorizontal:14,paddingVertical:8,borderRadius:10,borderWidth:1.2,borderColor:channel===option?'#0B3F36':'#E4DEC9',backgroundColor:channel===option?'#FFF4D6':'#F3EFE4'}}>
                <Text style={{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}}>{option==='sms'?'SMS':'WhatsApp'}</Text>
              </Pressable>)}
            </View>}
          </>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('next')}
          accessibilityState={{disabled:!canSend}}
          disabled={!canSend}
          onPress={()=>void send()}
          style={({pressed})=>({
            width:'100%',
            height:52,
            borderRadius:12,
            backgroundColor:canSend?'#FFB82E':'#F5E2B3',
            alignItems:'center',
            justifyContent:'center',
            position:'relative',
            transform:[{scale:pressed&&canSend?0.985:1}],
          })}
        >
          <Text style={{fontSize:15.5,fontFamily:'PlusJakartaSans_700Bold',color:canSend?'#0B3F36':'#8A7C58'}}>
            {sending?screenText('uiSending'):seconds?`${t('next')} (${seconds}s)`:t('next')}
          </Text>
          <View style={{position:'absolute',right:18}}>
            <Icon name="arrow" size={18} color={canSend?'#0B3F36':'#8A7C58'}/>
          </View>
        </Pressable>

        {!changeNumber && (
          <View style={{gap:10,paddingTop:8,alignItems:'center'}}>
            <View style={{flexDirection:'row',flexWrap:'wrap',justifyContent:'center',alignItems:'center',gap:14}}>
              {smsAvailable && (
                <Pressable accessibilityRole="button" disabled={disabled} onPress={()=>{userPickedMethod.current=true;setUseSms(v=>!v);setSmsError('');setSendErrorKey(undefined);}} hitSlop={8}>
                  <Text style={{fontSize:13.5,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}}>{useSms?copy.useEmailLink[language]:copy.usePhoneLink[language]}</Text>
                </Pressable>
              )}
              {recover && onUsePassword && (
                <Pressable accessibilityRole="button" disabled={disabled} onPress={onUsePassword} hitSlop={8}>
                  <Text style={{fontSize:13.5,fontFamily:'PlusJakartaSans_700Bold',color:'#145C4F'}}>{t('usePasswordInstead')}</Text>
                </Pressable>
              )}
              {recover && onUsePasskey && (
                <Pressable accessibilityRole="button" disabled={disabled} onPress={onUsePasskey} hitSlop={8}>
                  <Text style={{fontSize:13.5,fontFamily:'PlusJakartaSans_700Bold',color:'#145C4F'}}>{t('usePasskey')}</Text>
                </Pressable>
              )}
            </View>
            {!register && onSwitchToRegister && (
              <Pressable accessibilityRole="button" disabled={disabled} onPress={onSwitchToRegister} hitSlop={8} style={{paddingVertical:4}}>
                <Text style={{fontSize:13.5,color:'#546E68',fontFamily:'PlusJakartaSans_400Regular'}}>
                  {copy.newToYamu[language]}{' '}
                  <Text style={{fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}}>{t('completeRegistration')}</Text>
                </Text>
              </Pressable>
            )}
            {register && onSwitchToSignIn && (
              <Pressable accessibilityRole="button" disabled={disabled} onPress={onSwitchToSignIn} hitSlop={8} style={{paddingVertical:4}}>
                <Text style={{fontSize:13.5,color:'#546E68',fontFamily:'PlusJakartaSans_400Regular'}}>
                  {copy.alreadyHaveAccount[language]}{' '}
                  <Text style={{fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}}>{t('signIn')}</Text>
                </Text>
              </Pressable>
            )}
          </View>
        )}
      </>
    )}
    {!showProfile&&(changeError||sendErrorKey||!!smsError||!!error)&&<View style={{paddingHorizontal:12,paddingVertical:10,borderRadius:10,backgroundColor:'#FEF2F2',borderWidth:1,borderColor:'#FECACA'}}>
      <Text style={[styles.error,{fontSize:13}]} accessibilityRole="alert">{changeError?t('phoneCodeError'):sendErrorKey?t(sendErrorKey):smsError||error}</Text>
    </View>}
  </View></Reveal>;
}
