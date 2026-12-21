import { useEffect, useState } from 'react';
import { Text, TextInput, Pressable, View } from 'react-native';
import {Icon,locationLabel} from './Design';
import {palette} from './HeritageAssets';
import {useLanguage} from './Language';
import { Button, styles } from './Shell';
import { request } from './client';
import type { Point } from './PinMap';

type Place = Point & { id: string; label: string | null };
type List = { enabled: boolean; days: number; saved: Place[]; recent: Place[] };
type Props = {
  routeId: string; pickup?: Point; dropoff?: Point; disabled: boolean;
  standalone?: boolean;
  choose?: (point: Point, key: 'pickup' | 'dropoff', label?:string) => void;
};


export function Places({routeId, pickup, dropoff, disabled, choose, standalone=false}: Props) {
  const {t}=useLanguage();
  const [open, toggle] = useState(standalone);
  const [data, setData] = useState<List>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, edit] = useState<{id?:string; point:Point; label:string}>();
  const [remove, confirm] = useState('');
  const [selected, select] = useState('');
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setBusy(true);
    setData(undefined);
    setError('');
    request<List>('places/' + routeId, undefined, controller.signal)
      .then(value => { if (!controller.signal.aborted) setData(value); })
      .catch(() => { if (!controller.signal.aborted) setError('Reopen places to retry. You can still use the map.'); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [open, routeId]);

  function reset() {
    edit(undefined);
    select('');
    confirm('');
    setError('');
  }
  async function change(body: object) {
    setBusy(true);
    setError('');
    try {
      setData(await request<List>('places/' + routeId,body));
      reset();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not update places.'); }
    finally { setBusy(false); }
  }
  const blocked = disabled || busy;
  const row = (p:Place) => <View key={p.id} style={{borderWidth:1,borderColor:palette.border,borderRadius:14,padding:12,gap:8}}>
    <Pressable accessibilityRole="button" accessibilityState={{expanded:selected===p.id,disabled:blocked}}
      disabled={blocked} onPress={()=>{reset();if(selected!==p.id)select(p.id);}}
      style={{flexDirection:'row',alignItems:'center',gap:10,minHeight:44}}>
      <View style={{width:36,height:36,borderRadius:10,backgroundColor:palette['bg-surface-2'],alignItems:'center',justifyContent:'center'}}>
        <Icon name={p.label==='Home'?'home':p.label==='Work'?'briefcase':'mapPin'} size={18}/>
      </View>
      <Text style={[styles.body,{flex:1}]}>{locationLabel(p.label??'',t('destinationPin'))}</Text>
      <Icon name="settings" size={18}/>
    </Pressable>
    {data?.enabled&&choose&&<View style={{flexDirection:'row',gap:8}}>
      {(['pickup','dropoff'] as const).map(key=><View key={key} style={{flex:1}}>
        <Button secondary={key==='pickup'} disabled={blocked}
          label={key==='pickup'?t('pickup'):t('destination')} onPress={()=>{
            choose({latitude:p.latitude,longitude:p.longitude},key,p.label??undefined);
            reset();if(!standalone)toggle(false);
          }}/>
      </View>)}
    </View>}
    {selected===p.id&&<>
      {data?.enabled&&<Button secondary disabled={blocked} label={p.label?'Rename':'Save as favourite'}
        onPress={()=>{reset();edit({id:p.label?p.id:undefined,point:p,label:p.label??''});}}/>}
      <Button secondary disabled={blocked} label={remove===p.id?'Confirm removal':'Remove'}
        onPress={()=>remove===p.id?void change({action:'remove',id:p.id}):confirm(p.id)}/>
    </>}
  </View>;
  return <>
    {!standalone&&<Button secondary disabled={disabled || (busy && !!data)} label={open ? 'Close places' : 'Saved & recent places'}
      onPress={() => {reset();toggle(!open);}} />}
    {open && <View style={styles.card}>
      {busy && <Text style={styles.muted}>Updating places…</Text>}
      {data && <>
        {!data.enabled && <Text style={styles.muted}>Places are paused. You can still remove entries.</Text>}
        {draft ? <>
          <Text style={styles.heading}>{draft.id ? 'Rename place' : 'Save place'}</Text>
          <Text style={styles.body}>{t('selectedMap')}</Text>
          <View style={{flexDirection:'row',gap:10}}>
            {['Home','Work'].map(label => <View key={label} style={{flex:1}}>
              <Button secondary disabled={blocked} label={label} onPress={() => edit({...draft,label})} />
            </View>)}
          </View>
          <TextInput style={styles.input} accessibilityLabel="Place name" placeholder="Or enter a name"
            placeholderTextColor="#536761" maxLength={40} editable={!blocked} value={draft.label}
            onChangeText={label => edit({...draft,label})} />
          <Button label="Save" disabled={blocked || !draft.label.trim()} onPress={() => void change(draft.id
            ? {action:'rename', id:draft.id, label:draft.label}
            : {action:'save',latitude:draft.point.latitude,longitude:draft.point.longitude,label:draft.label})} />
          <Button secondary disabled={busy} label="Cancel" onPress={reset} />
        </> : <>
          <Text style={styles.heading}>Saved in this area</Text>
          {!standalone && data.enabled && !pickup && !dropoff && <Text style={styles.muted}>Tap the map first to save Home, Work or a favourite.</Text>}
          {data.enabled && pickup && <Button disabled={blocked} label="Save pickup" onPress={() => edit({point:pickup,label:''})} />}
          {data.enabled && dropoff && <Button disabled={blocked} label="Save drop-off" onPress={() => edit({point:dropoff,label:''})} />}
          {data.saved.map(row)}
          <Text style={styles.heading}>Recent destinations</Text>
          <Text style={styles.muted}>{data.days ? 'Up to 10 map bookings from the last ' + data.days + ' days. Clearing places keeps your ride history.' : 'Recent destinations are off.'}</Text>
          {data.recent.map(row)}
          {!!data.recent.length && <Button secondary disabled={blocked} label={remove==='all' ? 'Confirm clear recent' : 'Clear recent'}
            onPress={() => remove==='all' ? void change({action:'clear'}) : confirm('all')} />}
        </>}
      </>}
      {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
    </View>}
  </>;
}
