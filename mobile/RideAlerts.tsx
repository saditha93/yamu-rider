import {useLanguage} from './Language';
import { useEffect, useState } from 'react';
import { AppState, Linking, Platform, Pressable, Text } from 'react-native';
import * as N from 'expo-notifications';
import * as Store from 'expo-secure-store';
import { auth, request } from './client';

const configured = Platform.OS==='android' && process.env.EXPO_PUBLIC_ANDROID_PUSH==='1';
const key='yamu.push.v1';
type Binding={account:string;token:string};
async function binding():Promise<Binding|undefined> {
  const value=await Store.getItemAsync(key);
  return value ? JSON.parse(value) : undefined;
}
let chain=Promise.resolve();
function serial<T>(work:()=>Promise<T>) {
  const job=chain.then(work);
  chain=job.then(()=>{},()=>{});
  return job;
}
let generation=0;
export async function disconnectPush() {
  generation++;
  if (!configured) return;
  const job=serial(async()=>{
    const old=await binding();
    await Store.deleteItemAsync(key);
    await Promise.allSettled([
      old ? request('push/remove',{token:old.token}) : undefined,
      N.deleteNotificationChannelAsync('rides'),
      N.unregisterForNotificationsAsync(),N.dismissAllNotificationsAsync(),
    ]);
  });
  await Promise.race([job.catch(()=>{}),new Promise(resolve=>setTimeout(resolve,1800))]);
}

type State='off'|'on'|'busy'|'denied'|'error';
export function RideAlerts({role}:{role:'driver'|'rider'}) {
  const {language,t}=useLanguage();
  const [state,setState]=useState<State>('off');
  const [revision,refresh]=useState(0);
  useEffect(()=>{
    if (!configured) return;
    let active=true;
    const start=generation;
    function sync(optIn=false,rotated?:string) {
      void serial(async()=>{
        if (!active || start!==generation) return;
        const id=(await auth?.auth.getSession())?.data.session?.user.id;
        if (!id) return;
        const old=await binding();
        if (old && old.account!==id) {
          await Store.deleteItemAsync(key);
          await N.dismissAllNotificationsAsync();
          await N.unregisterForNotificationsAsync();
        }
        if (!optIn && old?.account!==id) return;
        if (rotated && old?.token===rotated) return;
        await N.setNotificationChannelAsync('rides',{name:t('alerts'),importance:N.AndroidImportance.HIGH,sound:'default'});
        const permission=await (optIn ? N.requestPermissionsAsync() : N.getPermissionsAsync());
        if (!permission.granted) {
          if (old) await request('push/remove',{token:old.token});
          if (active) setState(permission.canAskAgain?'off':'denied');
          return;
        }
        const token=rotated ?? (await N.getDevicePushTokenAsync()).data;
        if (typeof token!=='string' || !active || generation!==start) return;
        await request('push/register',{role,token,previous:old?.token,language});
        await Store.setItemAsync(key,JSON.stringify({token,account:id}));
        if (active) setState('on');
      }).catch(()=>{if(active)setState('error');});
    }
    sync(revision>0);
    const sub=N.addPushTokenListener(t=>{if(t.type==='android')sync(false,t.data);});
    const app=AppState.addEventListener('change',s=>{if(s==='active')sync();});
    return ()=>{active=false;sub.remove();app.remove();};
  },[role,revision,language]);
  if (!configured) return null;
  return <Pressable accessibilityRole="button" disabled={state==='busy'} style={{paddingVertical:14}}
    onPress={()=>{
      if (state==='denied') { void Linking.openSettings().then(()=>setState('off')).catch(()=>setState('error')); return; }
      setState('busy');
      if (state==='on') void disconnectPush().then(()=>{refresh(0);setState('off');});
      else refresh(n=>n+1);
    }}>
    <Text style={{color:'#104b41',fontWeight:'600',textAlign:'center'}}>
      {{off:t('enableAlerts'),on:t('disableAlerts'),busy:t('updatingAlerts'),
        denied:t('allowAlerts'),error:t('alertError')}[state]}
    </Text>
  </Pressable>;
}
