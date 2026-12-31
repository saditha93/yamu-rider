import {useCallback,useRef,useState} from 'react';
import {KeyboardAvoidingView,Modal,Platform,Pressable,ScrollView,Text,TextInput,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {Icon,Reveal} from './Design';
import {palette} from './HeritageAssets';
import {useLanguage} from './Language';
import {Button,styles,useForegroundRefresh} from './Ui';
import {request} from './client';

type Message={id:string;body:string;mine:boolean;sentAt:string};
type Draft={id:string;message:string};

export function TripChat({id,round}:{id:string;round:number}){
  const [open,setOpen]=useState(false);
  const {t}=useLanguage();
  return <>
    <Button secondary icon="chat" label={t(open?'closeRideChat':'rideChat')} onPress={()=>setOpen(value=>!value)}/>
    {open&&<Modal visible animationType="none" onRequestClose={()=>setOpen(false)}><Conversation round={round} id={id} close={()=>setOpen(false)}/></Modal>}
  </>;
}

function Conversation({id,round,close}:{id:string;round:number;close:()=>void}){
  const {t}=useLanguage();
  const [messages,setMessages]=useState<Message[]>();
  const [draft,setDraft]=useState('');
  const [error,setError]=useState(false);
  const [busy,setBusy]=useState(false);
  const pending=useRef<Draft|undefined>(undefined);
  const generation=useRef(0);
  const sending=useRef(false);
  const path='trips/'+id+'/chat';
  const refresh=useCallback(async(signal:AbortSignal)=>{
    const version=generation.current;
    if(sending.current)return;
    try{
      const list=await request<Message[]>(path,undefined,signal);
      if(!signal.aborted&&version===generation.current){setMessages(list);setError(false);}
    }catch{
      if(!signal.aborted&&version===generation.current)setError(true);
    }
  },[path]);
  useForegroundRefresh(refresh);
  async function send(value=draft){
    const message=value.trim();
    if(!message||sending.current)return;
    if(pending.current?.message!==message)pending.current={id:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2),message};
    sending.current=true;
    ++generation.current;
    setBusy(true);setError(false);
    try{
      setMessages(await request<Message[]>(path,{...pending.current,dispatchRound:round}));
      pending.current=undefined;
      setDraft('');
    }catch{setError(true);}
    finally{sending.current=false;setBusy(false);}
  }
  const quickReplies=['chatGate','chatWait','chatComing'] as const;
  return <SafeAreaView style={{flex:1,backgroundColor:palette['bg-canvas']}}>
    <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
      <Reveal duration={220}>
        <View style={{paddingHorizontal:15,paddingVertical:12,backgroundColor:palette['bg-surface'],borderBottomWidth:1,borderColor:palette.border,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10}}>
          <Text accessibilityRole="header" style={[styles.heading,{flex:1}]}>{t('rideChat')}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t('closeRideChat')} onPress={close} style={{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center',borderRadius:13,backgroundColor:palette['bg-surface-2']}}>
            <Icon name="x" size={20}/>
          </Pressable>
        </View>
      </Reveal>
      <ScrollView contentContainerStyle={{flexGrow:1,padding:14,gap:8}} keyboardShouldPersistTaps="handled">
        {!!messages&&!messages.length&&<Text style={[styles.muted,{textAlign:'center',marginTop:20}]}>{t('rideChatEmpty')}</Text>}
        {messages?.map(item=><View key={item.id} style={{
          alignSelf:item.mine?'flex-end':'flex-start',maxWidth:'82%',paddingVertical:10,paddingHorizontal:13,borderRadius:16,
          borderBottomRightRadius:item.mine?4:16,borderBottomLeftRadius:item.mine?16:4,
          backgroundColor:item.mine?palette['brand-primary']:palette['bg-surface'],borderWidth:item.mine?0:1,borderColor:palette.border,
        }}>
          <Text style={{fontSize:15,color:item.mine?'white':palette.ink}}>{item.body}</Text>
          <Text style={{fontSize:11,marginTop:3,color:item.mine?'#DCE8E0':palette['ink-secondary']}}>
            {new Date(item.sentAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}
          </Text>
        </View>)}
        {error&&<Text accessibilityRole="alert" style={styles.error}>{t('rideChatError')}</Text>}
      </ScrollView>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:6,padding:12,backgroundColor:palette['bg-surface']}}>
        {quickReplies.map(reply=><Pressable key={reply} accessibilityRole="button" disabled={busy} onPress={()=>{const value=t(reply);setDraft(value);void send(value);}}
          style={{padding:9,borderWidth:1,borderColor:palette.border,borderRadius:99,backgroundColor:palette['bg-surface-2']}}>
          <Text style={{fontSize:13,fontWeight:'700',color:palette.ink}}>{t(reply)}</Text>
        </Pressable>)}
      </View>
      <View style={{flexDirection:'row',gap:8,paddingHorizontal:12,paddingVertical:10,backgroundColor:palette['bg-surface'],borderTopWidth:1,borderColor:palette.border,alignItems:'center'}}>
        <TextInput accessibilityLabel={t('rideChatMessage')} placeholder={t('rideChatMessage')} style={[styles.input,{flex:1}]} value={draft} onChangeText={setDraft} maxLength={300} editable={!busy} multiline/>
        <Pressable accessibilityRole="button" accessibilityLabel={t('rideChatSend')} disabled={!draft.trim()||busy} onPress={()=>void send()}
          style={{minWidth:52,minHeight:52,borderRadius:13,alignItems:'center',justifyContent:'center',backgroundColor:palette['brand-primary'],opacity:(!draft.trim()||busy)?0.5:1}}>
          <Icon name="send" color="white" size={20}/>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
