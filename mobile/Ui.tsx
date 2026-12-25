import {useEffect} from 'react';
import {AppState,Pressable,StyleSheet,Text,View} from 'react-native';
import {Icon,type IconName} from './Design';
import {palette} from './HeritageAssets';
import {useLanguage} from './Language';
import {auth,fare,type Trip} from './client';

export const colors = { ink: palette.ink, teal: palette['brand-primary'], amber: palette['brand-accent'], paper: palette['bg-canvas'], muted: palette['ink-secondary'] };
export const styles = StyleSheet.create({
  canvas: { backgroundColor: colors.paper, flex: 1 },
  header: { paddingTop: 10, paddingHorizontal: 20, paddingBottom: 12, backgroundColor: colors.teal, flexDirection: 'row', alignItems: 'center', gap: 10 },
  brand: { color: 'white', fontSize: 21, fontFamily: 'Fraunces_800ExtraBold', flex: 1 },
  authHeader: { paddingHorizontal:16,paddingTop:12,paddingBottom:15,borderBottomLeftRadius:24,borderBottomRightRadius:24,overflow:'hidden',gap:10,shadowColor:'#0B3F36',shadowOffset:{width:0,height:6},shadowOpacity:0.18,shadowRadius:14,elevation:6 },
  authHeaderRow: { flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:8 },
  authTour: { minHeight:44,flexDirection:'row',gap:6,alignItems:'center',paddingHorizontal:9,borderRadius:13,backgroundColor:'rgba(255,255,255,0.14)' },
  authTourText: { color:'white',fontFamily:'PlusJakartaSans_700Bold',fontSize:12 },
  authBrand: { flexDirection:'row',alignItems:'center',gap:6 },
  authBrandText: { color:'white',fontFamily:'Fraunces_700Bold',fontSize:16 },
  authSegment: { padding:4,borderWidth:1,borderColor:'rgba(255,255,255,0.14)',borderRadius:14,backgroundColor:'rgba(0,0,0,0.22)' },
  authLink: {color:colors.teal,fontFamily:'PlusJakartaSans_700Bold',fontSize:14,textAlign:'center'},
  authSegmentLabel: { textAlign:'center',padding:8,borderRadius:10,backgroundColor:colors.amber,color:colors.ink,fontFamily:'PlusJakartaSans_700Bold' },
  page: { padding: 18, gap: 14, paddingBottom: 28 },
  card: { padding: 17, borderWidth: 1, borderColor: palette.border, borderRadius: 18, backgroundColor: 'white', gap: 12, shadowColor: '#0B3F36', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.09, shadowRadius: 14, elevation: 4 },
  title: { fontSize: 31, lineHeight: 37, fontFamily: 'Fraunces_800ExtraBold', color: colors.ink, letterSpacing: -1.4 },
  heading: { fontSize: 20, fontFamily: 'Fraunces_700Bold', color: colors.ink },
  body: { fontSize: 16, fontFamily: 'PlusJakartaSans_400Regular', color: colors.ink },
  muted: { fontSize: 15, fontFamily: 'PlusJakartaSans_400Regular', color: colors.muted },
  error: { fontSize: 15, fontFamily: 'PlusJakartaSans_500Medium', color: palette.danger },
  input: { minHeight: 56, borderWidth: 1, borderColor: palette['border-strong'], paddingHorizontal: 14, borderRadius: 11, fontSize: 16, fontFamily: 'PlusJakartaSans_400Regular', color: colors.ink, backgroundColor: 'white' },
  passwordRow: { position: 'relative' },
  passwordInput: { paddingRight: 54 },
  eye: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 48, alignItems: 'center', justifyContent: 'center' },
  button: { minHeight: 58, paddingHorizontal: 16, paddingVertical: 11, borderRadius: 18, backgroundColor: colors.amber, justifyContent: 'center', alignItems: 'center', flexDirection:'row',gap:10, shadowColor: '#D97706', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.24, shadowRadius: 12, elevation: 4 },
  secondary: { backgroundColor: '#F2EDE1', shadowColor: '#0B3F36', shadowOpacity: 0.06, elevation: 1 },
  disabled: { opacity: .5 },
  buttonText: { fontFamily: 'PlusJakartaSans_700Bold', color: colors.ink, fontSize: 15, textAlign:'center',flexShrink:1 },
  pin: { letterSpacing: 5, color: colors.teal, fontSize: 32, fontFamily: 'JetBrainsMono_700Bold' },
});

export function Button({ label, onPress, disabled, secondary, icon }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean; icon?:IconName }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled:!!disabled}} disabled={disabled}
    style={({pressed})=>[styles.button, secondary && styles.secondary, disabled && styles.disabled, pressed && {transform:[{scale:.96}],opacity:.9}]} onPress={onPress}>
    {icon&&<Icon name={icon} size={26}/>}<Text style={styles.buttonText}>{label}</Text>
  </Pressable>;
}

const receiptTime = new Intl.DateTimeFormat('en-LK', {
  timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short',
});

export function CashReceipt({ trip }: { trip: Trip }) {
  const {t}=useLanguage();
  if (!trip.cashRecordedAt) return <Text style={styles.error}>{t('noReceipt')}</Text>;
  return <View style={receiptStyles.panel}>
    {!!trip.discountMinor&&<Text style={styles.body}>{t('originalFare')} {fare(trip.originalFareMinor??trip.fareMinor)} · {t('discount')} {fare(trip.discountMinor)}</Text>}
    <View style={{flexDirection:"row",gap:10,alignItems:"center"}}><Icon name="check" size={28}/><Text style={[styles.heading,{flex:1}]}>{t('cashReceived')} · {fare(trip.fareMinor)}</Text></View>
    {!!trip.tipMinor&&<Text style={[styles.body,{color:palette['brand-primary'],fontFamily:'PlusJakartaSans_700Bold'}]}>Driver tip · {fare(trip.tipMinor)}</Text>}
    <Text style={styles.body}>{receiptTime.format(new Date(trip.cashRecordedAt))}</Text>
    <Text selectable style={styles.muted}>{t('receipt')} #{trip.id.slice(0, 12).toUpperCase()}</Text>
  </View>;
}

const receiptStyles = StyleSheet.create({
  panel: { padding: 14, gap: 6, borderRadius: 12, backgroundColor: '#e7f4ed' },
});


export function notifySync(topic = 'dispatch') {
  if (!auth) return;
  try {
    const ch = auth.channel('yamu:sync:' + topic);
    void ch.send({ type: 'broadcast', event: 'sync', payload: { ts: Date.now() } }).catch(() => {});
  } catch {}
}

export function useForegroundRefresh(load: (signal: AbortSignal) => Promise<void>, realtimeTopic?: string) {
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let running = false;
    let connected = false;
    async function poll() {
      if (running || controller.signal.aborted) return;
      clearTimeout(timer);
      running = true;
      try { if (AppState.currentState === 'active' || AppState.currentState === null) await load(controller.signal); }
      finally {
        running = false;
        if (!controller.signal.aborted) timer = setTimeout(poll, connected ? 15000 : 5000);
      }
    }
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void poll();
    });
    const channel = auth && realtimeTopic ? auth.channel('yamu:sync:' + realtimeTopic)
      .on('broadcast', { event: 'sync' }, () => { void poll(); })
      .subscribe(status => { connected = status === 'SUBSCRIBED'; }) : undefined;
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
      subscription.remove();
      if (auth && channel) void auth.removeChannel(channel);
    };
  }, [load, realtimeTopic]);
}
