import {receiptState} from './receipt';
import {localized as screenText,useLanguage} from './Language';
import {useEffect,useRef} from 'react';
import {recoveryLoop} from './recovery';
import {Alert,Share,AppState,Pressable,StyleSheet,Text,View} from 'react-native';
import {Icon,type IconName} from './Design';
import {auth,fare,type Trip} from './client';

export const colors = {
  ink: '#102A26',
  teal: '#0B3F36',
  amber: '#FFB82E',
  paper: '#FBF9F4',
  muted: '#546E68',
};

export const styles = StyleSheet.create({
  canvas: { backgroundColor: '#FBF9F4', flex: 1 },
  header: {
    paddingTop: 10,
    paddingHorizontal: 16,
    paddingBottom: 11,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E4DEC9',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  brand: { color: '#0B3F36', fontSize: 20, fontFamily: 'Fraunces_700Bold', flex: 1, letterSpacing: -0.4 },
  authHeader: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    backgroundColor: '#FBF9F4',
    borderBottomWidth: 1,
    borderBottomColor: '#E4DEC9',
    gap: 10,
  },
  authHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, width: '100%', maxWidth: 520, alignSelf: 'center' },
  authTour: { minHeight: 38, flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 13, borderRadius: 999, backgroundColor: '#F3EFE4', borderWidth: 1, borderColor: '#E4DEC9' },
  authTourText: { color: '#0B3F36', fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12 },
  authBrand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  authBrandText: { color: '#0B3F36', fontFamily: 'Fraunces_700Bold', fontSize: 17 },
  authSegment: { padding: 4, borderWidth: 1, borderColor: '#E4DEC9', borderRadius: 999, backgroundColor: '#F3EFE4', width: '100%', maxWidth: 520, alignSelf: 'center' },
  authLink: { color: '#0B3F36', fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, textAlign: 'center' },
  authSegmentLabel: { textAlign: 'center', paddingVertical: 9, paddingHorizontal: 10, borderRadius: 999, backgroundColor: '#FFFFFF', color: '#0B3F36', fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13.5, overflow: 'hidden' },
  page: { paddingHorizontal: 16, paddingTop: 14, gap: 14, paddingBottom: 34, width: '100%', maxWidth: 520, alignSelf: 'center', backgroundColor: '#FBF9F4' },
  card: {
    padding: 16,
    borderWidth: 1,
    borderColor: '#E4DEC9',
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    gap: 12,
    shadowColor: '#0B3F36',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 2,
  },
  title: { fontSize: 26, lineHeight: 33, fontFamily: 'Fraunces_800ExtraBold', color: '#0B3F36', letterSpacing: -0.5 },
  heading: { fontSize: 18.5, lineHeight: 24, fontFamily: 'Fraunces_700Bold', color: '#0B3F36', letterSpacing: -0.2 },
  body: { fontSize: 15, lineHeight: 22, fontFamily: 'PlusJakartaSans_400Regular', color: '#102A26' },
  muted: { fontSize: 13.5, lineHeight: 19, fontFamily: 'PlusJakartaSans_400Regular', color: '#546E68' },
  error: { fontSize: 13.5, lineHeight: 19, fontFamily: 'PlusJakartaSans_500Medium', color: '#DC2626' },
  input: {
    minHeight: 50,
    borderWidth: 1.2,
    borderColor: '#D5CCB6',
    paddingHorizontal: 14,
    borderRadius: 12,
    fontSize: 15,
    fontFamily: 'PlusJakartaSans_400Regular',
    color: '#102A26',
    backgroundColor: '#FFFFFF',
  },
  passwordRow: { position: 'relative' },
  passwordInput: { paddingRight: 52 },
  eye: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 48, alignItems: 'center', justifyContent: 'center' },
  button: {
    width: '100%',
    minHeight: 52,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: '#FFB82E',
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  secondary: { backgroundColor: '#F3EFE4', borderWidth: 1, borderColor: '#E4DEC9' },
  disabled: { opacity: 0.55 },
  buttonText: { fontFamily: 'PlusJakartaSans_700Bold', color: '#0B3F36', fontSize: 15, textAlign: 'center', flexShrink: 1 },
  pin: { letterSpacing: 5, color: '#0B3F36', fontSize: 30, fontFamily: 'JetBrainsMono_700Bold' },
});

export function Button({ label, onPress, disabled, secondary, icon }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean; icon?:IconName }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled:!!disabled}} disabled={disabled}
    style={({pressed})=>[styles.button, secondary && styles.secondary, disabled && styles.disabled, pressed && {transform:[{scale:.98}],opacity:.9}]} onPress={onPress}>
    {icon&&<Icon name={icon} size={19} color="#0B3F36"/>}<Text numberOfLines={1} ellipsizeMode="tail" style={styles.buttonText}>{label}</Text>
  </Pressable>;
}

const receiptTime = new Intl.DateTimeFormat('en-LK', {
  timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short',
});

export function FareReceipt({ trip }: { trip: Trip }) {
  const {t}=useLanguage();
  if (!trip.cashRecordedAt) return <Text style={styles.error}>{t('noReceipt')}</Text>;
  const state=receiptState(trip);
  const paid=state==='cash'||state==='paid';
  const method=trip.paymentMethod==='card'?t('flowCard'):trip.paymentMethod==='lankaqr'?'LankaQR':
    trip.paymentMethod==='wallet'?'Yamu Wallet':trip.paymentMethod==='cash'?t('cash'):t('receipt');
  const label={paid:t('receiptPaid'),cash:t('cashReceived'),failed:t('receiptFailed'),pending:t('receiptPending'),
    refunded:t('receiptRefunded'),unconfirmed:t('receiptUnknown')}[state];
  const when=receiptTime.format(new Date(trip.cashRecordedAt));
  const total=fare(trip.fareMinor+(trip.tipMinor??0));
  const rows=[
    [t('receiptFare'),fare((trip.originalFareMinor??trip.fareMinor+(trip.discountMinor??0))-(trip.waitingMinor??0))],
    ...(trip.waitingMinor?[[t('receiptWait'),fare(trip.waitingMinor)]]:[]),
    ...(trip.discountMinor?[[t('discount'),'−'+fare(trip.discountMinor)]]:[]),
    ...(trip.tipMinor?[[t('copyTipDriver'), '+'+fare(trip.tipMinor)]]:[]),
  ];
  async function share(){
    const message=['Yamu · '+t('receipt'),when,method+' · '+label,...rows.map(row=>row.join('  ')),t('receiptTotal')+'  '+total].join('\n');
    try{await Share.share({message});}catch{Alert.alert(t('failed'));}
  }
  return <View style={receiptStyles.panel}>
    <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
      <Icon name={paid?'check':state==='pending'?'clock':'receipt'} size={20} color={paid?'#087558':'#92400E'}/>
      <Text style={[styles.heading,{flex:1,fontSize:16}]}>{method} · {label}</Text>
    </View>
    <Text style={styles.muted}>{when}</Text>
    <View style={{borderBottomWidth:1,borderStyle:'dashed',borderColor:'#D3C9B6',marginVertical:6}}/>
    {rows.map(([title,amount])=><View key={title} style={{flexDirection:'row',gap:8,flexWrap:'wrap',justifyContent:'space-between'}}>
      <Text style={styles.muted}>{title}</Text><Text style={styles.body}>{amount}</Text>
    </View>)}
    <View style={{flexDirection:'row',gap:8,flexWrap:'wrap',justifyContent:'space-between',marginVertical:5}}>
      <Text style={styles.heading}>{t('receiptTotal')}</Text><Text style={styles.heading}>{total}</Text>
    </View>
    <Button secondary icon="share" label={t('receiptShare')} onPress={()=>void share()}/>
  </View>;
}

const receiptStyles = StyleSheet.create({
  panel: { padding: 14, gap: 6, borderRadius: 14, backgroundColor: '#FBF9F4', borderWidth: 1, borderColor: '#E4DEC9' },
});

export function notifySync(topic = 'dispatch') {
  if (!auth) return;
  try {
    const ch = auth.channel('yamu:sync:' + topic);
    void ch.send({ type: 'broadcast', event: 'sync', payload: { ts: Date.now() } }).catch(() => {});
  } catch {}
}

export function useForegroundRefresh(load: (signal: AbortSignal) => Promise<void|boolean>, realtimeTopic?: string, activeTrip=false) {
  const active=useRef<ReturnType<typeof recoveryLoop>|undefined>(undefined);
  useEffect(() => {
    const loop=recoveryLoop(load,()=>AppState.currentState==='active'||AppState.currentState===null,activeTrip);
    active.current=loop;
    const subscription=AppState.addEventListener('change',state=>{
      if(state==='active') void loop.refresh();
      else loop.pause();
    });
    const channel=auth && realtimeTopic ? auth.channel('yamu:sync:'+realtimeTopic)
      .on('broadcast',{event:'sync'},()=>{void loop.refresh();})
      .subscribe(status=>loop.connection(status==='SUBSCRIBED')) : undefined;
    void loop.refresh();
    return ()=>{
      active.current=undefined;
      loop.stop();
      subscription.remove();
      if(auth && channel) void auth.removeChannel(channel);
    };
  },[load,realtimeTopic,activeTrip]);
  return ()=>{void active.current?.refresh();};
}
