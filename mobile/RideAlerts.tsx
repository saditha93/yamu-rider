import {localized as screenText} from './Language';
import {useLanguage} from './Language';
import { useEffect, useState, useRef } from 'react';
import { AppState, Linking, Platform, Pressable, Text, Vibration } from 'react-native';
import * as N from 'expo-notifications';
import * as Store from 'expo-secure-store';
import { auth, request } from './client';

const configured = Platform.OS==='android' && process.env.EXPO_PUBLIC_ANDROID_PUSH==='1';
const key='yamu.push.v1';
export async function setupRiderAlertChannel() {
  if (Platform.OS !== 'android') return;
  await N.setNotificationChannelAsync('rides', {
    name: screenText('uiRideAlerts'),
    importance: N.AndroidImportance.MAX,
    enableVibrate: true,
    vibrationPattern: [0, 250, 150, 250],
    enableLights: true,
    lightColor: '#E8A838',
    lockscreenVisibility: N.AndroidNotificationVisibility.PUBLIC,
  }).catch(() => {});
}
export function alertRiderUpdate(title: string, body: string) {
  try { Vibration.vibrate([0, 220, 120, 220]); } catch { /* ignore */ }
  void N.scheduleNotificationAsync({
    content: {
      title,
      body,
      sound: true,
      priority: N.AndroidNotificationPriority.MAX,
      ...(Platform.OS === 'android' ? { channelId: 'rides' } : {}),
    },
    trigger: null,
  }).catch(() => {});
}
N.setNotificationHandler({handleNotification:async()=>({shouldShowBanner:true,shouldShowList:true,shouldPlaySound:true,shouldSetBadge:false})});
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
export function useRideAlerts(role:'driver'|'rider',ready:boolean) {
  const {language,t}=useLanguage();
  const [state,setState]=useState<State>('off');
  const [revision,refresh]=useState(0);
  const optInRequested=useRef(false);
  useEffect(()=>{
    if (!configured || !ready) {
      optInRequested.current=false;
      setState('off');
      return;
    }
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
        if (!optIn && old?.account!==id) {
          if (active) setState('off');
          return;
        }
        if (rotated && old?.token===rotated) return;
        await setupRiderAlertChannel();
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
    sync(optInRequested.current);
    optInRequested.current=false;
    const sub=N.addPushTokenListener(t=>{if(t.type==='android')sync(false,t.data);});
    const app=AppState.addEventListener('change',s=>{if(s==='active')sync();});
    return ()=>{active=false;sub.remove();app.remove();};
  },[role,revision,language,ready]);
  if (!configured) return null;
  return <Pressable accessibilityRole="button" disabled={state==='busy'} style={{paddingVertical:14}}
    onPress={()=>{
      if (state==='denied') { void Linking.openSettings().then(()=>setState('off')).catch(()=>setState('error')); return; }
      setState('busy');
      if (state==='on') void disconnectPush().then(()=>{refresh(n=>n+1);setState('off');});
      else { optInRequested.current=true;refresh(n=>n+1); }
    }}>
    <Text style={{color:'#104b41',fontWeight:'600',textAlign:'center'}}>
      {{off:t('enableAlerts'),on:t('disableAlerts'),busy:t('updatingAlerts'),
        denied:t('allowAlerts'),error:t('alertError')}[state]}
    </Text>
  </Pressable>;
}
