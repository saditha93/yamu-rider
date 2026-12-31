import {packageLabel} from './Language';
import {localized as screenText} from './Language';
import { useState } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';
import { Button, styles } from './Ui';
import { fare } from './client';

export type Window = { leadMinutes: number; horizonDays: number; serverTime: string };
export type Reservation = {
  categoryName?:string; id: string; pickup: string; dropoff: string; pickupAt: string; fareMinor: number;
  status: string; reason: string | null;
};

export function pickupTime(iso: string) {
  return new Date(iso).toLocaleString('en-GB', {
    timeZone: 'Asia/Colombo', weekday:'short', day:'numeric', month:'short',
    hour:'2-digit', minute:'2-digit', hour12:false,
  }) + ' · Sri Lanka';
}

export function SchedulePicker({ window, disabled, submit, back }: {
  window: Window; disabled: boolean; submit: (iso:string)=>void; back:()=>void;
}) {
  const min = Date.parse(window.serverTime) + window.leadMinutes * 60000;
  const max = Date.parse(window.serverTime) + window.horizonDays * 86400000;
  const initial = Math.ceil((min + 60000)/900000)*900000;
  const local = new Date(initial + 330*60000);
  const [day,setDay] = useState(local.getTime());
  const [digits,setDigits] = useState(local.toISOString().slice(11,16).replace(':',''));
  const date = new Date(day).toISOString().slice(0,10);
  const valid = /^([01]\d|2[0-3])[0-5]\d$/.test(digits);
  const time = digits.slice(0,2) + (digits.length>2 ? ':'+digits.slice(2) : '');
  const value = valid ? Date.parse(date+'T'+time+':00+05:30') : NaN;
  const inside = value >= min && value <= max;
  return <>
    <Text style={styles.heading}>{screenText('uiSchedulePickup')}</Text>
    <Text style={styles.body}>{new Date(day).toLocaleDateString('en-GB',{timeZone:'UTC',dateStyle:'full'})}</Text>
    <View style={{flexDirection:'row', gap:8}}>
      <Button secondary disabled={disabled || Date.parse(date+'T00:00+05:30')<=min}
        label={screenText('uiPreviousDay')} onPress={()=>setDay(day-86400000)} />
      <Button secondary disabled={disabled || Date.parse(date+'T00:00+05:30')+86400000>max}
        label={screenText('uiNextDay')} onPress={()=>setDay(day+86400000)} />
    </View>
    <Text style={styles.muted}>{screenText('uiSriLankaTime24HourClockHh')}</Text>
    <TextInput accessibilityLabel={screenText('uiPickupTime')} editable={!disabled} value={time} keyboardType="number-pad"
      selectTextOnFocus onChangeText={s=>setDigits(s.replace(/\D/g,'').slice(0,4))} style={styles.input}/>
    <Text style={styles.muted}>{screenText('copyBookFrom')} {window.leadMinutes} {screenText('copyBookTo')} {window.horizonDays} {screenText('copyBookInfo')}</Text>
    {!inside && <Text style={styles.error}>{screenText('uiChooseAValidTimeWithinTheBooking')}</Text>}
    <Button disabled={disabled || !inside} label={inside ? 'Reserve · '+pickupTime(new Date(value).toISOString()) : screenText('uiReserveRide')}
      onPress={()=>submit(new Date(value).toISOString())} />
    <Button secondary disabled={disabled} label={screenText('uiBackToFare')} onPress={back} />
  </>;
}

export function Upcoming({ items, disabled, cancel }: {
  items: Reservation[]; disabled:boolean; cancel:(id:string)=>void;
}) {
  return <>{items.map(item=><View key={item.id} style={styles.card}>
    <Text style={styles.heading}>{item.status==='scheduled' ? 'Upcoming pickup' : 'Reservation update'}</Text>
    <Text style={styles.body}>{pickupTime(item.pickupAt)}</Text>
    {item.categoryName&&<Text style={styles.muted}>{packageLabel(item.categoryName)}</Text>}
    <Text style={styles.body}>{item.pickup} → {item.dropoff} · {fare(item.fareMinor)}</Text>
    {item.status==='scheduled' ? <>
      <Text style={styles.muted}>{screenText('uiReservedNoDriverYetMatchingStarts5')}</Text>
      <Button secondary disabled={disabled} label={screenText('uiCancelReservation')} onPress={()=>Alert.alert(
        screenText('uiCancelReservation'), pickupTime(item.pickupAt), [
          { text:screenText('uiKeepRide'),style:'cancel' },{text:screenText('uiCancelReservation'),style:'destructive',onPress:()=>cancel(item.id)}
        ])}/>
    </> : <Text style={styles.error}>{item.reason || 'Reservation cancelled'}</Text>}
  </View>)}</>;
}
