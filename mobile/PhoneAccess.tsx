import {useEffect,useRef,useState} from 'react';
import {Pressable,Text,TextInput,View} from 'react-native';
import {auth} from './client';
import {Reveal} from './Design';
import {palette} from './HeritageAssets';
import {useLanguage} from './Language';
import {Button,styles} from './Shell';

export function PhoneAccess({register,busy,error,verify,changeNumber=false,recover=false}:{register:boolean;busy:boolean;error:string;verify?:(phone:string,code:string,name?:string)=>Promise<void>;changeNumber?:boolean;recover?:boolean}){
  const {t}=useLanguage();
  const [email,setEmail]=useState('');
  const [number,setNumber]=useState('');
  const [phone,setPhone]=useState('');
  const [name,setName]=useState('');
  const [code,setCode]=useState('');
  const [showProfile,setShowProfile]=useState(false);
  const [channel,setChannel]=useState<'sms'|'whatsapp'>('sms');
  const [updated,setUpdated]=useState(false);
  const [changeError,setChangeError]=useState(false);
  const [sendError,setSendError]=useState(false);
  const [sending,setSending]=useState(false);
  const [until,setUntil]=useState(0);
  const [seconds,setSeconds]=useState(0);
  const pending=useRef(false);
  const local=number.replace(/^0/,'');
  const valid=(!recover?/^7[0-9]{8}$/.test(local):/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()));
  const disabled=busy||sending;
  const codeLength=recover?8:6;
  useEffect(()=>{
    if(!until)return;
    function update(){setSeconds(Math.max(0,Math.ceil((until-Date.now())/1000)));}
    update();
    const timer=setInterval(update,1000);
    return()=>clearInterval(timer);
  },[until]);

  async function send(){
    if(!auth||pending.current||busy||seconds>0||!valid)return;
    pending.current=true;setSending(true);setSendError(false);
    try{
      const destination=recover?email.trim():'+94'+local;
      const {error}=recover?await auth.auth.signInWithOtp({email:destination,options:{shouldCreateUser:false}}):changeNumber?await auth.auth.updateUser({phone:destination}):await auth.auth.signInWithOtp({phone:destination,options:{channel,shouldCreateUser:register}});
      if(error)throw error;
      setPhone(destination);setCode('');setShowProfile(false);setSeconds(60);setUntil(Date.now()+60000);
    }catch{setSendError(true);}
    finally{pending.current=false;setSending(false);}
  }

  async function confirm(){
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
    <Text accessibilityRole="header" style={styles.heading}>{t(recover?'recoverAccount':changeNumber?'changeMobile':register?'phoneRegister':'phoneSignIn')}</Text>
    {register&&<View accessibilityLabel={t(showProfile?'registrationProfile':'registrationMobile')} style={{flexDirection:'row',gap:6}}>
      {[false,true].map(profile=><View key={String(profile)} style={{flex:1,height:5,borderRadius:5,
        backgroundColor:profile&&!showProfile?palette['bg-surface-3']:palette['brand-accent']}}/>)}
    </View>}
    {showProfile?<><Text style={styles.body}>{t('registrationProfile')}</Text>
      <TextInput style={styles.input} accessibilityLabel={t('registrationName')} placeholder={t('registrationName')}
        placeholderTextColor={palette['ink-secondary']} value={name} onChangeText={setName} autoComplete="name" maxLength={100} editable={!disabled}/>
      <Button icon="check" label={t('completeRegistration')} disabled={disabled||name.trim().length<2} onPress={()=>void confirm()}/>
      <Button secondary label={t('back')} disabled={disabled} onPress={()=>setShowProfile(false)}/>
    </>:updated?<Text accessibilityLiveRegion="polite" style={styles.body}>{t('mobileUpdated')}</Text>:phone?<><Text style={styles.body}>{phone}</Text>
      <View style={{position:'relative'}}>
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{flexDirection:'row',gap:5}}>
          {Array.from({length:codeLength},(_,i)=><Text key={i} style={{flex:1,textAlign:'center',paddingVertical:12,borderRadius:9,borderWidth:1,borderColor:palette.border,backgroundColor:palette['bg-surface-2'],fontFamily:'JetBrainsMono_700Bold',color:palette.ink}}>{code[i]??'•'}</Text>)}
        </View>
        <TextInput value={code} onChangeText={value=>setCode(value.replace(/\D/g,'').slice(0,codeLength))} keyboardType="number-pad" autoComplete="one-time-code"
          accessibilityLabel={t(recover?'recoveryCode':'phoneCode')} editable={!disabled} style={{position:'absolute',inset:0,color:'transparent'}}/>
      </View>
      <Button icon="check" label={t(register?'continue':'phoneVerify')} disabled={disabled||code.length!==codeLength}
        onPress={()=>{if(register)setShowProfile(true);else void confirm();}}/>
      <Button secondary label={seconds?`${t('phoneResend')} (${seconds}s)`:t('phoneResend')} disabled={disabled||seconds>0} onPress={()=>void send()}/>
      <Button secondary label={t(recover?'back':'phoneEdit')} disabled={disabled} onPress={()=>{setPhone('');setCode('');setSendError(false);}}/>
    </>:<>
      {recover?<><Text style={styles.body}>{t('recoveryHint')}</Text>
        <Text style={styles.body}>{t('email')}</Text>
        <TextInput style={styles.input} accessibilityLabel={t('email')} autoComplete="email" keyboardType="email-address"
          autoCapitalize="none" autoCorrect={false} value={email} onChangeText={setEmail} editable={!disabled}/>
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
    </>}
    {changeError&&<Text style={styles.error} accessibilityRole="alert">{t('phoneCodeError')}</Text>}
    {sendError&&<Text style={styles.error} accessibilityRole="alert">{t('phoneDeliveryError')}</Text>}
    {!!error&&<Text style={styles.error} accessibilityRole="alert">{error}</Text>}
  </View></Reveal>;
}
