import {useEffect} from 'react';
import {AppState,Pressable,StyleSheet,Text,View} from 'react-native';
import {Icon,type IconName} from './Design';
import {palette} from './HeritageAssets';
import {useLanguage} from './Language';
import {auth,fare,type Trip} from './client';

export const colors = { ink: palette.ink, teal: palette['brand-primary'], amber: palette['brand-accent'], paper: palette['bg-canvas'], muted: palette['ink-secondary'] };
export const styles = StyleSheet.create({
  canvas: { backgroundColor: colors.paper, flex: 1 },
  header: { paddingTop: 10, paddingHorizontal: 18, paddingBottom: 12, backgroundColor: colors.teal, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  brand: { color: 'white', fontSize: 21, fontFamily: 'Fraunces_800ExtraBold', flex: 1, letterSpacing: -0.4 },
  authHeader: { paddingHorizontal:16,paddingTop:14,paddingBottom:18,borderBottomLeftRadius:28,borderBottomRightRadius:28,overflow:'hidden',gap:12,shadowColor:'#0B3F36',shadowOffset:{width:0,height:8},shadowOpacity:0.2,shadowRadius:18,elevation:7 },
  authHeaderRow: { flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,width:'100%',maxWidth:520,alignSelf:'center' },
  authTour: { minHeight:40,flexDirection:'row',gap:6,alignItems:'center',paddingHorizontal:13,borderRadius:999,backgroundColor:'rgba(255,255,255,0.16)' },
  authTourText: { color:'white',fontFamily:'PlusJakartaSans_700Bold',fontSize:12 },
  authBrand: { flexDirection:'row',alignItems:'center',gap:9 },
  authBrandText: { color:'white',fontFamily:'Fraunces_700Bold',fontSize:17 },
  authSegment: { padding:4,borderWidth:1,borderColor:'rgba(255,255,255,0.16)',borderRadius:999,backgroundColor:'rgba(0,0,0,0.22)',width:'100%',maxWidth:520,alignSelf:'center' },
  authLink: {color:colors.teal,fontFamily:'PlusJakartaSans_700Bold',fontSize:14,textAlign:'center'},
  authSegmentLabel: { textAlign:'center',paddingVertical:9,paddingHorizontal:10,borderRadius:999,backgroundColor:colors.amber,color:colors.ink,fontFamily:'PlusJakartaSans_700Bold',fontSize:13.5,overflow:'hidden' },
  page: { paddingHorizontal: 16, paddingTop: 16, gap: 14, paddingBottom: 34, width: '100%', maxWidth: 520, alignSelf: 'center' },
  card: { padding: 18, borderWidth: 1, borderColor: 'rgba(15,61,62,0.09)', borderRadius: 24, backgroundColor: 'white', gap: 12, shadowColor: '#0B3F36', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.08, shadowRadius: 18, elevation: 4 },
  title: { fontSize: 28, lineHeight: 34, fontFamily: 'Fraunces_800ExtraBold', color: colors.ink, letterSpacing: -0.9 },
  heading: { fontSize: 19, lineHeight: 25, fontFamily: 'Fraunces_700Bold', color: colors.ink },
  body: { fontSize: 15, lineHeight: 22, fontFamily: 'PlusJakartaSans_400Regular', color: colors.ink },
  muted: { fontSize: 13.5, lineHeight: 19, fontFamily: 'PlusJakartaSans_400Regular', color: colors.muted },
  error: { fontSize: 14, lineHeight: 20, fontFamily: 'PlusJakartaSans_500Medium', color: palette.danger },
  input: { minHeight: 52, borderWidth: 1.5, borderColor: palette['border-strong'], paddingHorizontal: 15, borderRadius: 16, fontSize: 15, fontFamily: 'PlusJakartaSans_400Regular', color: colors.ink, backgroundColor: '#FDFBF7' },
  passwordRow: { position: 'relative' },
  passwordInput: { paddingRight: 54 },
  eye: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 48, alignItems: 'center', justifyContent: 'center' },
  button: { width: '100%', minHeight: 52, paddingHorizontal: 18, paddingVertical: 11, borderRadius: 999, backgroundColor: colors.amber, justifyContent: 'center', alignItems: 'center', flexDirection:'row',gap:8, shadowColor: '#D97706', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.24, shadowRadius: 12, elevation: 4 },
  secondary: { backgroundColor: '#F2EDE1', shadowColor: '#0B3F36', shadowOpacity: 0.05, elevation: 1 },
  disabled: { opacity: .5 },
  buttonText: { fontFamily: 'PlusJakartaSans_700Bold', color: colors.ink, fontSize: 14.5, textAlign:'center',flexShrink:1 },
  pin: { letterSpacing: 5, color: colors.teal, fontSize: 32, fontFamily: 'JetBrainsMono_700Bold' },
});

export function Button({ label, onPress, disabled, secondary, icon }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean; icon?:IconName }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled:!!disabled}} disabled={disabled}
    style={({pressed})=>[styles.button, secondary && styles.secondary, disabled && styles.disabled, pressed && {transform:[{scale:.97}],opacity:.9}]} onPress={onPress}>
    {icon&&<Icon name={icon} size={20}/>}<Text numberOfLines={1} ellipsizeMode="tail" style={styles.buttonText}>{label}</Text>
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
  panel: { padding: 15, gap: 6, borderRadius: 18, backgroundColor: '#E7F4ED', borderWidth: 1, borderColor: '#BCE0C9' },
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
