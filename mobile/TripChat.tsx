import {useCallback,useRef,useState} from 'react';
import {Text,TextInput,View} from 'react-native';
import {palette} from './HeritageAssets';
import {useLanguage} from './Language';
import {Button,styles,useForegroundRefresh} from './Shell';
import {request} from './client';

type Message={id:string;body:string;mine:boolean;sentAt:string};
type Draft={id:string;message:string};

export function TripChat({id}:{id:string}){
  const [open,setOpen]=useState(false);
  const {t}=useLanguage();
  return <>
    <Button secondary icon="chat" label={t(open?'closeRideChat':'rideChat')} onPress={()=>setOpen(value=>!value)}/>
    {open&&<Conversation id={id}/>}
  </>;
}

function Conversation({id}:{id:string}){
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
  async function send(){
    const message=draft.trim();
    if(!message||sending.current)return;
    if(pending.current?.message!==message)pending.current={id:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2),message};
    sending.current=true;
    ++generation.current;
    setBusy(true);setError(false);
    try{
      setMessages(await request<Message[]>(path,pending.current));
      pending.current=undefined;
      setDraft('');
    }catch{setError(true);}
    finally{sending.current=false;setBusy(false);}
  }
  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.heading}>{t('rideChat')}</Text>
    {!!messages&&!messages.length&&<Text style={styles.muted}>{t('rideChatEmpty')}</Text>}
    {messages?.slice(-12).map(item=><Text key={item.id} style={[styles.body,{
      alignSelf:item.mine?'flex-end':'flex-start',maxWidth:'90%',padding:10,borderRadius:16,
      backgroundColor:item.mine?palette['brand-accent-soft']:palette['bg-surface-2'],
    }]}>{item.body}</Text>)}
    {error&&<Text accessibilityRole="alert" style={styles.error}>{t('rideChatError')}</Text>}
    <TextInput accessibilityLabel={t('rideChatMessage')} style={styles.input} value={draft} onChangeText={setDraft} maxLength={300} editable={!busy} multiline/>
    <Button icon="send" label={t('rideChatSend')} disabled={!draft.trim()||busy} onPress={()=>void send()}/>
  </View>;
}
