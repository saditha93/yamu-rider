import {localized as screenText} from './Language';
import {sendEmailCode} from './emailAccess';
import {useEffect,useRef,useState} from 'react';
import {AppState,Pressable,Text,TextInput,View} from 'react-native';
import {auth} from './client';
import {Icon,Reveal} from './Design';
import {palette} from './HeritageAssets';
import {useLanguage,type Message} from './Language';
import {Button,styles} from './Ui';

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
}){
  const {t,language}=useLanguage();
  const [smsAvailable,setSmsAvailable]=useState(false);
  const [useSms,setUseSms]=useState(false);
  const [smsError,setSmsError]=useState('');
  const [email,setEmail]=useState('');
  const [number,setNumber]=useState('');
  const [phone,setPhone]=useState('');
  const [name,setName]=useState('');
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
  const lastAutoPasted=useRef('');
  const pending=useRef(false);
  const codeInputRef=useRef<TextInput>(null);
  const local=number.replace(/^0/,'');
  const emailFlow=(recover||emailRegistration)&&!useSms;
  const valid=(!emailFlow?/^7[0-9]{8}$/.test(local):/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))&&(!emailRegistration||name.trim().length>=2);
  const disabled=busy||sending;
  const codeLength=6;
  const apiBase=(process.env.EXPO_PUBLIC_API_URL??'').replace(/\/$/,'');
  useEffect(()=>{
    if(changeNumber||!apiBase)return;
    let live=true;
    fetch(`${apiBase}/v1/auth/sms/config`).then(r=>r.ok?r.json():null).then((d:{enabled?:boolean}|null)=>{
      if(live&&d?.enabled)setSmsAvailable(true);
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
          body:JSON.stringify({phone:destination,role,...(name.trim().length>=2?{name:name.trim()}:{})}),
        });
        const body=await res.json().catch(()=>({})) as {message?:string};
        if(!res.ok){setSmsError(language==='en'&&body.message||screenText('uiCouldNotSendSmsCode'));return;}
        setPhone(destination);setCode('');setShowProfile(false);setSeconds(60);setUntil(Date.now()+60000);
        return;
      }
      const {error}=emailFlow?await sendEmailCode(auth.auth,destination,emailRegistration):changeNumber?await auth.auth.updateUser({phone:destination}):await auth.auth.signInWithOtp({phone:destination,options:{channel,shouldCreateUser:register}});
      if(error){
        const errCode=typeof (error as {code?:string}).code==='string'?(error as {code?:string}).code:'';
        const errStatus=(error as {status?:number}).status;
        if(emailFlow&&!emailRegistration&&(errCode==='otp_disabled'||/signups not allowed/i.test(error.message||''))){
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
    if(useSms&&apiBase&&auth){
      if(pending.current)return;
      pending.current=true;setSending(true);setSmsError('');
      try{
        const res=await fetch(`${apiBase}/v1/auth/sms/verify`,{
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({phone,code,role,...(name.trim().length>=2?{name:name.trim()}:{})}),
        });
        const body=await res.json().catch(()=>({})) as {tokenHash?:string;message?:string};
        if(!res.ok||!body.tokenHash){setSmsError(language==='en'&&body.message||screenText('uiIncorrectSmsCode'));return;}
        const {error:otpErr}=await auth.auth.verifyOtp({token_hash:body.tokenHash,type:'magiclink'});
        if(otpErr)setSmsError(language==='en'&&otpErr.message||screenText('uiCouldNotSignInWithSmsCode'));
      }catch{setSmsError(screenText('uiCouldNotVerifySmsCodeTryAgain'));}
      finally{pending.current=false;setSending(false);}
      return;
    }
    if(!changeNumber){await verify?.(phone,code,register?name.trim():undefined);return;}
    if(!auth||pending.current)return;
    pending.current=true;setSending(true);setChangeError(false);
    try{
      const {error}=await auth.auth.verifyOtp({phone,token:code,type:'phone_change'});
      if(error)throw error;
      setUpdated(true);
    }catch{setChangeError(true);}
    finally{pending.current=false;setSending(false);}
  }

  return <Reveal duration={230}><View style={styles.card}>
    <View style={{flexDirection:'row',alignItems:'center',gap:11}}>
      <View style={{width:40,height:40,borderRadius:14,backgroundColor:palette['brand-primary'],alignItems:'center',justifyContent:'center'}}>
        <Icon name="shield" size={20} color="#FBF8F3"/>
      </View>
      <Text accessibilityRole="header" style={[styles.heading,{flex:1}]}>{t(emailRegistration?'completeRegistration':recover?'signIn':changeNumber?'changeMobile':register?'phoneRegister':'phoneSignIn')}</Text>
    </View>
    {smsAvailable&&!changeNumber&&!phone&&<View style={{flexDirection:'row',gap:5,padding:4,borderRadius:999,backgroundColor:palette['bg-surface-2'],borderWidth:1,borderColor:palette.border}}>
      {([['email','Email'],['sms','+94 SMS']] as const).map(([m,lbl])=>{
        const sel=(m==='sms')===useSms;
        return <Pressable key={m} accessibilityRole="tab" accessibilityState={{selected:sel}} onPress={()=>{setUseSms(m==='sms');setSmsError('');setSendErrorKey(undefined);}}
          style={{flex:1,minHeight:38,borderRadius:999,alignItems:'center',justifyContent:'center',backgroundColor:sel?palette['brand-primary']:'transparent'}}>
          <Text style={{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:sel?'white':palette['ink-secondary']}}>{lbl}</Text>
        </Pressable>;
      })}
    </View>}
    {!!smsError&&<Text accessibilityRole="alert" style={styles.error}>{smsError}</Text>}
    {register&&!emailRegistration&&<View accessibilityLabel={t(showProfile?'registrationProfile':'registrationMobile')} style={{flexDirection:'row',gap:6}}>
      {[false,true].map(profile=><View key={String(profile)} style={{flex:1,height:5,borderRadius:5,
        backgroundColor:profile&&!showProfile?palette['bg-surface-3']:palette['brand-accent']}}/>)}
    </View>}
    {showProfile?<><Text style={styles.body}>{t('registrationProfile')}</Text>
      <TextInput style={styles.input} accessibilityLabel={t('registrationName')} placeholder={t('registrationName')}
        placeholderTextColor={palette['ink-secondary']} value={name} onChangeText={setName} autoComplete="name" maxLength={100} editable={!disabled}/>
      <Button icon="check" label={t('completeRegistration')} disabled={disabled||name.trim().length<2} onPress={()=>void confirm()}/>
      <Button secondary label={t('back')} disabled={disabled} onPress={()=>setShowProfile(false)}/>
    </>:updated?<Text accessibilityLiveRegion="polite" style={styles.body}>{t('mobileUpdated')}</Text>:phone?<><Text style={styles.body}>{phone}</Text>
      <View style={{position:'relative',height:54}}>
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{flexDirection:'row',gap:8,height:54}}>
          {Array.from({length:codeLength},(_,i)=>{
            const active=i===Math.min(code.length,codeLength-1);
            const filled=i<code.length;
            return <View key={i} style={{flex:1,height:54,alignItems:'center',justifyContent:'center',borderRadius:12,borderWidth:active?2:1.5,borderColor:active?palette['brand-primary']:filled?palette['brand-accent']:palette.border,backgroundColor:active?'#F0FAF9':palette['bg-surface-2']}}>
              <Text style={{fontSize:22,fontFamily:'JetBrainsMono_700Bold',color:filled?palette.ink:palette['ink-secondary']}}>{code[i]??'•'}</Text>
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
        <Text style={[styles.muted,{flex:1,minWidth:120}]}>{clipNotice||t('otpPasteHint')}</Text>
        <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
          <Pressable accessibilityRole="button" disabled={disabled} onPress={()=>void pasteFromClipboard(true)}
            style={({pressed})=>({paddingHorizontal:11,paddingVertical:6,borderRadius:99,backgroundColor:'#E4F3EB',borderWidth:1,borderColor:'#A7F3D0',opacity:pressed||disabled?0.65:1})}>
            <Text style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:'#047857'}}>{screenText('uiPasteCode')}</Text>
          </Pressable>
          {code.length>0&&<Pressable accessibilityRole="button" disabled={disabled} onPress={()=>{setCode('');setClipNotice('');codeInputRef.current?.focus();}} hitSlop={8}>
            <Text style={[styles.authLink,{fontSize:13}]}>{t('clearCode')}</Text>
          </Pressable>}
        </View>
      </View>
      <Button icon="check" label={t(emailRegistration?'completeRegistration':register?'continue':'phoneVerify')} disabled={disabled||code.length!==codeLength}
        onPress={()=>{if(register&&!emailRegistration)setShowProfile(true);else void confirm();}}/>
      <Button secondary label={seconds?`${t('phoneResend')} (${seconds}s)`:t('phoneResend')} disabled={disabled||seconds>0} onPress={()=>void send()}/>
      <Button secondary label={t(emailFlow?'back':'phoneEdit')} disabled={disabled} onPress={()=>{setPhone('');setCode('');setSendErrorKey(undefined);}}/>
    </>:<>
      {emailFlow?<><Text style={styles.body}>{t(emailRegistration?'emailRegistrationHint':'emailCodeHint')}</Text>
        {emailRegistration&&<><Text style={styles.body}>{t('registrationName')}</Text><TextInput style={styles.input} accessibilityLabel={t('registrationName')} placeholder={t('registrationName')} placeholderTextColor={palette['ink-secondary']} autoComplete="name" value={name} onChangeText={setName} maxLength={100} editable={!disabled}/></>}
        <Text style={styles.body}>{t('email')}</Text>
        <TextInput style={styles.input} accessibilityLabel={t('email')} placeholder="name@example.com" placeholderTextColor={palette['ink-secondary']} autoComplete="email" keyboardType="email-address"
          autoCapitalize="none" autoCorrect={false} value={email} onChangeText={v=>{setEmail(v);if(sendErrorKey)setSendErrorKey(undefined);}} editable={!disabled}/>
      </>:<><Text style={styles.body}>{t('phoneNumber')}</Text>
      <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
        <Text style={styles.heading}>+94</Text>
        <TextInput style={[styles.input,{flex:1}]} accessibilityLabel={t('phoneNumber')} keyboardType="phone-pad" autoComplete="tel-national"
          value={number} onChangeText={value=>setNumber(value.replace(/\D/g,'').slice(0,10))} editable={!disabled}/>
      </View>
      {!changeNumber&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
        {(['sms','whatsapp'] as const).map(option=><Pressable key={option} accessibilityRole="radio" accessibilityState={{checked:channel===option}} disabled={disabled} onPress={()=>setChannel(option)}
          style={{padding:12,borderRadius:13,backgroundColor:channel===option?palette['brand-accent-soft']:palette['bg-surface-2']}}>
          <Text style={styles.body}>{option==='sms'?'SMS':'WhatsApp'}</Text>
        </Pressable>)}
      </View>}
      </>}
      <Button icon="message" label={seconds?`${t('phoneSend')} (${seconds}s)`:t('phoneSend')} disabled={disabled||seconds>0||!valid} onPress={()=>void send()}/>
      {sendErrorKey==='emailAccountNotFound'&&onSwitchToRegister&&<Button secondary label={t('completeRegistration')} disabled={disabled} onPress={onSwitchToRegister}/>}
      {recover&&(onUsePassword||onUsePasskey)&&<View style={{flexDirection:'row',alignItems:'center',gap:10,marginVertical:2}}>
        <View style={{flex:1,height:1,backgroundColor:palette.border}}/>
        <Text style={[styles.muted,{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',textTransform:'uppercase',letterSpacing:0.8}]}>{screenText('uiOr')}</Text>
        <View style={{flex:1,height:1,backgroundColor:palette.border}}/>
      </View>}
      {recover&&onUsePassword&&<Button secondary icon="lock" disabled={disabled} label={t('usePasswordInstead')} onPress={onUsePassword}/>}
      {recover&&onUsePasskey&&<Button secondary icon="shield" disabled={disabled} label={t('usePasskey')} onPress={onUsePasskey}/>}
    </>}
    {(changeError||sendErrorKey||!!error)&&<View style={{paddingHorizontal:12,paddingVertical:10,borderRadius:12,backgroundColor:'#FEF2F2',borderWidth:1,borderColor:'#FECACA'}}>
      <Text style={[styles.error,{fontSize:13}]} accessibilityRole="alert">{changeError?t('phoneCodeError'):sendErrorKey?t(sendErrorKey):error}</Text>
    </View>}
  </View></Reveal>;
}
