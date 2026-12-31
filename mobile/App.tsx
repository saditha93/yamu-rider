import {canEditTip} from './receipt';
import {ScreenRecovery} from './ScreenRecovery';
import {confirmRideCall,type RideCall} from './RideCall';
import {localized as screenText} from './Language';
import {useFonts} from 'expo-font';
import {Fraunces_700Bold,Fraunces_800ExtraBold} from '@expo-google-fonts/fraunces';
import {PlusJakartaSans_400Regular,PlusJakartaSans_500Medium,PlusJakartaSans_700Bold} from '@expo-google-fonts/plus-jakarta-sans';
import {JetBrainsMono_700Bold} from '@expo-google-fonts/jetbrains-mono';
import {LanguageProvider,useLanguage} from './Language';
import {PickupWait} from './PickupWait';
import {useMotion,Icon,Reveal,locationLabel,type IconName,RouteSummary,Tile} from './Design';
import {Safety} from './Safety';
import {TripChat} from './TripChat';
import {TripSharing} from './TripSharing';
import { RouteEditor } from './RouteEditor';
import {TrafficEta} from './TrafficEta';
import { SchedulePicker, Upcoming, pickupTime, type Reservation, type Window } from './Schedules';
import { Rating, ratingTagLabel } from './History';
import {GoogleMap,decodeRoute} from './GoogleMap';
import { PinMap, type Area, type RideDraft } from './PinMap';
import { useEffect, useCallback, useRef, useState } from 'react';
import { Alert, Animated,Easing,Image,useWindowDimensions,AppState, BackHandler, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { fare, request, type Trip } from './client';
import {Shell,type PlaceSelection,type RebookDraft} from './Shell';
import {SavedCards,type SavedCard} from './SavedCards';
import {alertRiderUpdate,setupRiderAlertChannel} from './RideAlerts';
import {Button,FareReceipt,notifySync,styles,useForegroundRefresh} from './Ui';
import {VehicleArt} from './VehicleArt';

type Route = Area & { dropoff: string };
type Category={
  code:string;name:string;seats:number;multiplier:number;
  firstKmIncluded?:number;firstKmMinor?:number;extraKmMinor?:number;perMinMinor?:number;minFareMinor?:number;
  promoBadge?:string|null;imageUrl?:string|null;sortOrder?:number;
};
type AvailablePromo={code:string;percent:number;fixedMinor:number;expiresAt:string;firstRide:boolean;categoryCode:string|null};
const categoryIcons:Record<string,IconName>={tuk:'tuk',flex:'car',economy:'car',standard:'car',car:'car',van:'van',xl:'van'};

type RidePackage={id:string;code:string;name:string;kind:'hourly'|'airport'|'outstation';categoryCode:string;hours:number;includedKm:number;extraKmMinor:number;baseFareMinor:number;description:string};
type Quote = Route & { ridePackage?: RidePackage; originalFareMinor?:number;discountMinor?:number;promotionCode?:string|null; categoryName?:string;categoryCode?:string;encodedPolyline?:string; stops?:{latitude:number;longitude:number}[]; schedule?: Window; fareMinor: number; expiresAt: string; meters?: number; distanceSource?:string; durationSeconds?:number; baseMinor?: number; perKmMinor?: number; firstKmIncluded?: number; firstKmMinor?: number; extraKmMinor?: number; pricingMode?: string };

function OngoingRiderIcon() {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" accessible={false}>
      <Circle cx={11.5} cy={5.5} r={2.3} fill="#FF6B4A"/>
      <Path d="M8.5 9.2L11.5 10.2L14 12.2M11.5 10.2V19M9 19H14" stroke="#FF6B4A" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"/>
      <Path d="M17.5 13.5C17.5 15.2 16 17 16 17C16 17 14.5 15.2 14.5 13.5C14.5 12.67 15.17 12 16 12C16.83 12 17.5 12.67 17.5 13.5Z" fill="#FFB82E"/>
      <Circle cx={6} cy={10.5} r={1.8} fill="#0B3F36"/>
    </Svg>
  );
}

function DriverPosition({ point }: { point: NonNullable<Trip['driverLocation']> }) {
  const {t}=useLanguage();
  const [error, setError] = useState('');
  const captured = Date.parse(point.capturedAt);
  const [expired, setExpired] = useState<number>();
  const valid = Number.isFinite(captured) && Number.isFinite(point.latitude) && Number.isFinite(point.longitude)
    && Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180;
  useEffect(() => {
    if (!valid) return;
    const check = () => { if (Date.now() >= captured + 30000) setExpired(captured); };
    const timer = setTimeout(check, Math.max(0, captured + 30000 - Date.now()));
    const subscription = AppState.addEventListener('change', check);
    setError('');
    return () => { clearTimeout(timer); subscription.remove(); };
  }, [captured, valid]);
  if (!valid || expired === captured || Date.now() - captured >= 30000 || captured > Date.now() + 5000)
    return <Text style={styles.muted}>{screenText('uiWaitingForAFreshDriverPosition')}</Text>;
  function openMap() {
    if (Date.now() - captured >= 30000) {
      setError(t('freshLocation'));
      return;
    }
    const query = encodeURIComponent(point.latitude + ',' + point.longitude);
    void Linking.openURL('https://www.google.com/maps/search/?api=1&query=' + query)
      .catch(() => setError(t('mapsError')));
  }
  return <>
    <Text style={styles.muted}>{screenText('copyPositionAt')} {new Date(captured).toLocaleTimeString()}</Text>
    <Button icon="navigation" secondary label={screenText('uiViewDriverOnMap')} onPress={openMap} />
    {!!error && <Text style={styles.error}>{error}</Text>}
  </>;
}

type DriverPriority = {
  tier: 'Platinum' | 'Gold' | 'Silver' | 'Standard';
  priorityScore: number;
  bestTripEligible: boolean;
  avgRating: number | null;
  totalRatings: number;
  topBadges: Array<{ code: string; count: number }>;
};
type ActiveTrip = Trip & { quoteId?:string; driverPriority?: DriverPriority | null };

const tierStyles: Record<DriverPriority['tier'], { bg: string; border: string; text: string; icon: string }> = {
  Platinum: { bg: '#0B3F36', border: '#FFB82E', text: '#FFD670', icon: '✦' },
  Gold: { bg: '#FFF4D6', border: '#FFB82E', text: '#92400E', icon: '★' },
  Silver: { bg: '#F3EFE4', border: '#D5CCB6', text: '#102A26', icon: '◆' },
  Standard: { bg: '#FBF9F4', border: '#E4DEC9', text: '#546E68', icon: '●' },
};

function PickupCheck({ trip, stale }: { trip: ActiveTrip; stale: boolean }) {
  const {t,language}=useLanguage();
  const identity = trip.pickupIdentity;
  const priority = trip.driverPriority ?? null;
  const tierStyle = priority ? tierStyles[priority.tier] : null;
  const topBadges = priority?.topBadges?.filter(b => b && typeof b.code === 'string').slice(0, 3) ?? [];
  const [confirmed, setConfirmed] = useState(false);
  const [photos, setPhotos] = useState<{ profilePhoto: string | null; vehiclePhoto: string | null }>({ profilePhoto: null, vehiclePhoto: null });
  useEffect(() => {
    const ctrl = new AbortController();
    request<{ profilePhoto: string | null; vehiclePhoto: string | null }>(`trips/${trip.id}/driver-photos`, undefined, ctrl.signal)
      .then(res => { if (!ctrl.signal.aborted && res) setPhotos(res); })
      .catch(() => {});
    return () => ctrl.abort();
  }, [trip.id]);
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active') setConfirmed(false);
    });
    return () => listener.remove();
  }, []);
  if (!identity) return <Text style={styles.error}>{screenText('uiVehicleDetailsUnavailableWaitForConfirmationBefore')}</Text>;
  return <View style={{ backgroundColor: '#FFFFFF', borderRadius: 18, padding: 15, gap: 12, borderWidth: 1, borderColor: '#E4DEC9' }}>
    <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
      <View style={{position:'relative'}}>
        {photos.profilePhoto
          ? <Image source={{uri:'data:image/jpeg;base64,'+photos.profilePhoto}} style={{width:56,height:56,borderRadius:28,borderWidth:2,borderColor:'#FFB82E'}} accessibilityLabel={screenText('uiDriverPortrait')}/>
          : <View style={{width:56,height:56,borderRadius:28,backgroundColor:'#0B3F36',alignItems:'center',justifyContent:'center',borderWidth:2,borderColor:'#FFB82E'}}><Text style={[styles.heading,{color:'#FFFFFF'}]}>{identity.name.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase()}</Text></View>}
        <View style={{position:'absolute',bottom:-1,right:-1,width:20,height:20,borderRadius:10,backgroundColor:'#10B981',borderWidth:2,borderColor:'#FFFFFF',alignItems:'center',justifyContent:'center'}}>
          <Icon name="check" size={11} color="#FFFFFF"/>
        </View>
      </View>
      <View style={{flex:1,minWidth:0,gap:4}}>
        <View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:6}}>
          <Text numberOfLines={1} style={[styles.heading,{flexShrink:1}]}>{identity.name}</Text>
          {priority&&tierStyle&&(priority.tier!=='Standard'||priority.bestTripEligible)&&<View style={{paddingHorizontal:8,paddingVertical:2.5,borderRadius:99,backgroundColor:tierStyle.bg,borderWidth:1,borderColor:tierStyle.border}}>
            <Text style={{fontSize:10.5,fontFamily:'PlusJakartaSans_700Bold',color:tierStyle.text}}>{tierStyle.icon} {priority.tier}</Text>
          </View>}
          {priority&&typeof priority.avgRating==='number'&&<View style={{flexDirection:'row',alignItems:'center',gap:3,paddingHorizontal:7,paddingVertical:2,borderRadius:99,backgroundColor:'#FBF9F4',borderWidth:1,borderColor:'#E4DEC9'}}>
            <Text style={{fontSize:11,color:'#FFB82E'}}>★</Text>
            <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}}>{priority.avgRating.toFixed(1)}</Text>
            {priority.totalRatings>0&&<Text style={{fontSize:10,fontFamily:'PlusJakartaSans_500Medium',color:'#546E68'}}>({priority.totalRatings})</Text>}
          </View>}
          {!!trip.categoryName&&<View style={{paddingHorizontal:8,paddingVertical:2,borderRadius:99,backgroundColor:'#FFF4D6'}}>
            <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}}>{trip.categoryName}</Text>
          </View>}
        </View>
        <Text numberOfLines={1} style={[styles.body,{fontSize:13,color:'#546E68'}]}>{identity.colour} · {identity.vehicle}</Text>
      </View>
    </View>
    {topBadges.length>0&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
      {topBadges.map(badge=><View key={badge.code} style={{flexDirection:'row',alignItems:'center',gap:4,paddingHorizontal:9,paddingVertical:4,borderRadius:999,backgroundColor:'#E6F4EE',borderWidth:1,borderColor:'#A7DFC6'}}>
        <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}}>✓ {ratingTagLabel(badge.code,language)}</Text>
        {badge.count>1&&<Text style={{fontSize:10.5,fontFamily:'PlusJakartaSans_700Bold',color:'#145C4F'}}>· {badge.count}</Text>}
      </View>)}
    </View>}
    <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,paddingHorizontal:12,paddingVertical:10,borderRadius:12,backgroundColor:'#FBF9F4',borderWidth:1.2,borderColor:'#FFB82E'}}>
      <View style={{gap:1}}>
        <Text style={{fontSize:10,fontFamily:'PlusJakartaSans_700Bold',color:'#546E68',letterSpacing:0.7}}>{screenText('uiVehicleNumber')}</Text>
        <Text accessibilityLabel={'Registration plate '+identity.plate.split('').join(' ')} style={{fontFamily:'JetBrainsMono_700Bold',fontSize:19,color:'#0B3F36',letterSpacing:1}}>{identity.plate}</Text>
      </View>
      <View style={{alignItems:'flex-end',gap:1,flexShrink:1}}>
        <Text style={{fontSize:10,fontFamily:'PlusJakartaSans_700Bold',color:'#546E68',letterSpacing:0.7}}>{screenText('uiVehicle')}</Text>
        <Text numberOfLines={1} style={{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:'#102A26'}}>{identity.colour} {identity.vehicle}</Text>
      </View>
    </View>
    {photos.vehiclePhoto
      ? <Image source={{uri:'data:image/jpeg;base64,'+photos.vehiclePhoto}} style={{width:'100%',height:165,borderRadius:14,backgroundColor:'#F3EFE4'}} resizeMode="cover" accessibilityLabel={screenText('uiAssignedVehiclePhoto')}/>
      : <View style={{flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:12,paddingVertical:10,borderRadius:12,backgroundColor:'#FBF9F4',borderWidth:1,borderColor:'#E4DEC9'}}>
          <Icon name={categoryIcons[trip.categoryCode??'standard']??'car'} size={18} color="#0B3F36"/>
          <Text style={[styles.muted,{fontSize:12,flex:1}]}>{identity.colour} {identity.vehicle} ({identity.plate})</Text>
        </View>}
    {trip.status !== 'in_progress' && <>
      <Text style={styles.muted}>{trip.guestName ? 'Ask your passenger to check the vehicle and plate before boarding. If they differ, keep the PIN private and cancel the ride.' : 'Check the vehicle and plate before boarding. If they differ, keep your PIN private and cancel the ride.'}</Text>
      {trip.status === 'arrived' && !!trip.pickupPin && !stale && (confirmed
        ? <><Text style={styles.body}>{trip.guestName ? screenText('uiGiveThisPinToYourGuestAfter') : screenText('uiTellYourDriverThisPickupPin')}</Text><View style={{flexDirection:'row',gap:8,justifyContent:'center'}}>{trip.pickupPin.split('').map((digit,index)=><View key={index} style={{width:44,height:48,borderRadius:10,backgroundColor:'#FFF4D6',borderWidth:1.2,borderColor:'#FFB82E',alignItems:'center',justifyContent:'center'}}><Text style={[styles.pin,{fontSize:23,letterSpacing:0}]}>{digit}</Text></View>)}</View>
          <Button secondary label={t('hidePin')} onPress={() => setConfirmed(false)} /></>
        : <Button label={t('showPin')} onPress={() => setConfirmed(true)} />)}
    </>}
  </View>;
}

function TripMap({
  trip,
  stale,
  mapType='standard',
  onToggleMapType,
  height,
  onBookAnother,
  onCancelQuick,
}: {
  trip:Trip;
  stale:boolean;
  mapType?:'standard'|'hybrid';
  onToggleMapType?:()=>void;
  height?:number;
  onBookAnother?:()=>void;
  onCancelQuick?:()=>void;
}){
  const captured=Date.parse(trip.driverLocation?.capturedAt??'');
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  const driver=!stale&&now-captured>=-5000&&now-captured<30000?trip.driverLocation:undefined;
  if(!trip.mapDetails?.pickup)return driver?<GoogleMap fullBleed center={driver} driver={driver} categoryCode={trip.categoryCode} mapType={mapType} onToggleMapType={onToggleMapType} height={height??260} follow/>:null;
  const searching=trip.status==='requested'&&!stale;
  return <View style={{position:'relative',overflow:'hidden'}}>
    <GoogleMap fullBleed center={trip.mapDetails.pickup} pickup={trip.mapDetails.pickup} dropoff={trip.mapDetails.dropoff}
      stops={trip.mapDetails.stops} route={decodeRoute(trip.mapDetails.encodedPolyline)} driver={driver} categoryCode={trip.categoryCode} searching={searching} height={height??(searching?430:270)} fitRoute={!searching} mapType={mapType} onToggleMapType={onToggleMapType} mapToggleBottom={20}/>
    {searching&&<>
      <View pointerEvents="box-none" style={{position:'absolute',top:14,left:14,right:14,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
        <View style={{width:42}}/>
        {onBookAnother ? (
          <Pressable accessibilityRole="button" onPress={onBookAnother}
            style={({pressed})=>({paddingHorizontal:18,paddingVertical:11,borderRadius:999,backgroundColor:'#0B3F36',borderWidth:1,borderColor:'rgba(255,184,46,0.35)',shadowColor:'#0B3F36',shadowOpacity:0.24,shadowRadius:8,elevation:4,opacity:pressed?0.85:1})}>
            <Text style={{color:'#FFFFFF',fontFamily:'PlusJakartaSans_700Bold',fontSize:13}}>{screenText('uiBookAnotherRide')}</Text>
          </Pressable>
        ) : <View/>}
        {onCancelQuick ? (
          <Pressable accessibilityRole="button" onPress={onCancelQuick}
            style={({pressed})=>({paddingHorizontal:16,paddingVertical:10,borderRadius:999,backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#E4DEC9',shadowColor:'#0B3F36',shadowOpacity:0.15,shadowRadius:6,elevation:4,opacity:pressed?0.8:1})}>
            <Text style={{color:'#0B3F36',fontFamily:'PlusJakartaSans_700Bold',fontSize:13}}>{screenText('uiCancel')}</Text>
          </Pressable>
        ) : <View style={{width:42}}/>}
      </View>
      <View pointerEvents="none" style={{position:'absolute',left:0,right:0,top:0,bottom:0,alignItems:'center',justifyContent:'center'}}>
        <View style={{alignItems:'center',transform:[{translateY:-22}]}}>
          <View style={{paddingHorizontal:14,paddingVertical:6,borderRadius:999,backgroundColor:'#0B3F36',borderWidth:1,borderColor:'rgba(255,184,46,0.45)',shadowColor:'#0B3F36',shadowOpacity:0.24,shadowRadius:6,elevation:4,marginBottom:4}}>
            <Text style={{color:'#FFFFFF',fontFamily:'PlusJakartaSans_700Bold',fontSize:12.5}}>{screenText('uiPickup')}</Text>
          </View>
          <View style={{width:14,height:14,borderRadius:7,backgroundColor:'#0B3F36',borderWidth:3,borderColor:'#FFB82E'}}/>
        </View>
      </View>
    </>}
  </View>;
}

function TripSteps({status}:{status:Trip['status']}){
  const {t}=useLanguage();
  const steps=['assigned','arrived','in_progress','completed'] as const;
  const labels=['stepMatched','stepArrived','stepOnTrip','stepDropoff'] as const;
  const current=steps.findIndex(step=>step===status);
  return <View style={{flexDirection:'row',gap:5}}>
    {steps.map((step,index)=><View key={step} accessible accessibilityState={{selected:index===current}}
      style={{flex:1,minHeight:34,justifyContent:'center',alignItems:'center',backgroundColor:index===current?'#FFB82E':index<current?'#E6F4EE':'#F3EFE4',borderRadius:8,padding:4}}>
      <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36',textAlign:'center'}}>{t(labels[index])}</Text>
    </View>)}
  </View>;
}

function SearchTimer({ trip }: { trip: Trip }) {
  const [seconds, setSeconds] = useState<number>();
  useEffect(() => {
    if (!trip.searchUntil || !trip.serverTime) return;
    const end = performance.now() + Date.parse(trip.searchUntil) - Date.parse(trip.serverTime);
    const tick = () => setSeconds(Math.max(0, Math.ceil((end - performance.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [trip.searchUntil, trip.serverTime]);
  if (seconds == null) return null;
  return <Text style={styles.muted}>{seconds
    ? 'Looking for a driver · ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + ' remaining'
    : screenText('uiCheckingFinalSearchResult')}</Text>;
}

function CancelRide({ disabled, cancel, cancellationMinor, initiallyOpen = false }: { disabled: boolean; cancel: (reason: string) => void; cancellationMinor:number; initiallyOpen?:boolean }) {
  const {t}=useLanguage();
  const [open, setOpen] = useState(initiallyOpen);
  useEffect(() => { if (initiallyOpen) setOpen(true); }, [initiallyOpen]);
  if (!open) return <Button icon="close" secondary disabled={disabled} label={t('cancelRide')} onPress={() => setOpen(true)} />;
  return <View style={{ gap: 9 }}>
    <Text style={styles.heading}>{t('cancelQuestion')}</Text>
    <Text style={styles.muted}>{screenText('uiChooseAReasonToCancelThisRide')}</Text>
    {cancellationMinor>0&&<Text style={styles.body}>{screenText('copyPlanChange')} {fare(cancellationMinor)} {screenText('copyFeeApplies')}</Text>}
    {([['Plans changed','plansChanged'],['Wait too long','longWait'],['Wrong pickup','wrongPickup'],['Vehicle mismatch','vehicleMismatch'],['Other','other']] as const).map(([reason,label]) =>
      <Button key={reason} secondary disabled={disabled} label={t(label)} onPress={() => cancel(reason)} />)}
    <Button disabled={disabled} label={t('keepRide')} onPress={() => setOpen(false)} />
  </View>;
}

function VehicleCard({category,option,selected,disabled,onPress,onInfo,etaMins}:{
  category:Category;option:Quote;selected:boolean;disabled:boolean;onPress:()=>void;onInfo?:()=>void;etaMins:number;single?:boolean;
}){
  const motion=useMotion();
  const progress=useRef(new Animated.Value(0)).current;
  useEffect(()=>{
    const target=selected?1:0;
    if(!motion){progress.setValue(target);return;}
    const transition=Animated.timing(progress,{toValue:target,duration:160,
      easing:Easing.bezier(.22,1.18,.36,1),useNativeDriver:true});
    transition.start();
    return ()=>transition.stop();
  },[selected,motion,progress]);
  const stars = Math.max(0.5, (option.fareMinor / 10000)).toFixed(1);
  return <Animated.View style={{width:124,transform:[
    {scale:progress.interpolate({inputRange:[0,1],outputRange:[1,1.02]})}]}}>
    <Pressable accessibilityRole="button" accessibilityState={{selected,disabled}} disabled={disabled} onPress={onPress}
      style={({pressed})=>({width:124,alignItems:'center',gap:5,paddingHorizontal:8,paddingVertical:11,borderWidth:selected?2:1,borderRadius:16,
        borderColor:selected?'#0B3F36':'#E4DEC9',backgroundColor:selected?'#FFFBEB':'#FFFFFF',
        shadowColor:'#0B3F36',shadowOffset:{width:0,height:selected?5:1},
        shadowRadius:selected?10:3,shadowOpacity:selected?.12:.04,elevation:selected?3:1,opacity:pressed?.82:1})}>
      <Text style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}}>{etaMins} {etaMins===1?'min':'mins'}</Text>
      <VehicleArt code={category.code} imageUrl={category.imageUrl} width={66} height={42}/>
      <View style={{flexDirection:'row',alignItems:'center',gap:4}}>
        <Text numberOfLines={1} style={{fontSize:12.5,fontFamily:'PlusJakartaSans_700Bold',color:'#102A26'}}>{category.name.replace(/^Yamu\s+/i,'')}</Text>
        <Text style={{fontSize:11,color:'#546E68'}}>👤{category.seats}</Text>
      </View>
      <View style={{flexDirection:'row',alignItems:'center',gap:3}}>
        <Text numberOfLines={1} style={{fontSize:12.5,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}}>{fare(option.fareMinor)}</Text>
        {onInfo&&<Pressable hitSlop={8} onPress={e=>{e.stopPropagation();onInfo();}} style={{width:16,height:16,borderRadius:8,borderWidth:1,borderColor:'#0B3F36',alignItems:'center',justifyContent:'center'}}>
          <Text style={{fontSize:9.5,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}}>i</Text>
        </Pressable>}
      </View>
      <View style={{flexDirection:'row',alignItems:'center',gap:3,paddingTop:2}}>
        <Text style={{fontSize:11,color:'#FFB82E'}}>★</Text>
        <Text style={{fontSize:10.5,fontFamily:'PlusJakartaSans_500Medium',color:'#546E68'}}>{stars} {screenText('copyRatingStars')}</Text>
      </View>
    </Pressable>
  </Animated.View>;
}

function Rider({visible,selection,onSelectionHandled,rebook,onRebookHandled}:{visible:boolean;selection?:PlaceSelection;onSelectionHandled:()=>void;rebook?:RebookDraft;onRebookHandled:()=>void}) {
  const {t}=useLanguage();
  const {height:windowHeight}=useWindowDimensions();
  const [trip, setTrip] = useState<ActiveTrip>();
  const [activeRides,setActiveRides]=useState<ActiveTrip[]>([]);
  const [maxRides,setMaxRides]=useState(1);
  const additional=useRef(false);
  const uncertainQuote=useRef<string|undefined>(undefined);
  const ride = useRef<ActiveTrip | undefined>(undefined);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [later,setLater] = useState(false);
  const [scheduleNext,setScheduleNext]=useState(false);
  const [mapType,setMapType] = useState<'standard'|'hybrid'>('standard');
  const [ongoingModal,setOngoingModal] = useState(false);
  const [confirmPickupOpen,setConfirmPickupOpen] = useState(false);
  const [quickCancelOpen,setQuickCancelOpen] = useState(false);
  const [driverNote,setDriverNote] = useState('');
  const [secondaryPhone,setSecondaryPhone] = useState('');
  const [quoteNearby,setQuoteNearby] = useState<{latitude:number;longitude:number;categoryCode:string;etaMinutes:number}[]>([]);
  const [bookingPanel,setBookingPanel]=useState<'fare'|'options'|'payment'|'note'|'promo'>();
  const [paymentMethod,setPaymentMethod]=useState<'cash'|'lankaqr'|'card'|'wallet'>('cash');
  const [paymentCfg,setPaymentCfg]=useState<{cardEnabled:boolean;lankaQrEnabled?:boolean;provider?:string;lkrPerUsd?:number}>({cardEnabled:false,lankaQrEnabled:false,lkrPerUsd:300});
  const [walletBalanceMinor,setWalletBalanceMinor]=useState(0);
  const [savedCards,setSavedCards]=useState<SavedCard[]>([]);
  const [activePkg,setActivePkg]=useState<RidePackage>();
  const packageTerms=(pkg:RidePackage)=>t('packageTerms',{hours:pkg.hours,km:pkg.includedKm,rate:fare(pkg.extraKmMinor)});
  const [packages,setPackages]=useState<RidePackage[]>([]);
  const [selectedPkg,setSelectedPkg]=useState<RidePackage>();
  const [lankaQr,setLankaQr]=useState<{tripId:string;reference:string;amountMinor:number;qrImageBase64:string}>();
  const [inRidePayModal,setInRidePayModal]=useState(false);
  useEffect(()=>{if(paymentMethod==='card'&&savedCards.length===0)setPaymentMethod('cash');},[savedCards.length,paymentMethod]);
  const [announcementBanner,setAnnouncementBanner]=useState('');
  const [items,setItems] = useState<Reservation[]>([]);
  const revision = useRef(0);
  const [quote, setQuote] = useState<Quote>();
  const [promo,setPromo]=useState('');
  const [guestName, setGuestName] = useState<string>();
  const [areaId, setAreaId] = useState<string>();
  const [categories,setCategories]=useState<Category[]>([]);
  const [availablePromos,setAvailablePromos]=useState<AvailablePromo[]>([]);
  const [preferredCategory,setPreferredCategory]=useState<string>();
  const [chooseCategory,setChooseCategory]=useState(false);
  const [offers,setOffers]=useState<Quote[]>([]);
  const fareRequest=useRef<{routeId:string;plan?:RideDraft}|undefined>(undefined);
  const [expired,setExpired]=useState(false);
  useEffect(()=>{
    if(!offers.length)return;
    const remaining=Math.min(...offers.map(q=>Date.parse(q.expiresAt)))-Date.now();
    const timeout=setTimeout(()=>{
      setExpired(true);
      setConfirmPickupOpen(false);
      setBookingPanel(undefined);
    },Math.max(0,remaining));
    return ()=>clearTimeout(timeout);
  },[offers]);
  const [draft,setDraft]=useState<RideDraft>();
  useEffect(()=>{
    const p=draft?.pins.pickup;
    if(!quote||!p)return;
    const ctrl=new AbortController();
    request<{drivers:{latitude:number;longitude:number;categoryCode:string;etaMinutes:number}[]}>(`drivers/nearby?lat=${p.latitude}&lng=${p.longitude}`,undefined,ctrl.signal)
      .then(res=>{if(!ctrl.signal.aborted&&Array.isArray(res?.drivers))setQuoteNearby(res.drivers);})
      .catch(()=>{});
    return()=>ctrl.abort();
  },[!!quote,draft?.pins.pickup?.latitude,draft?.pins.pickup?.longitude]);
  const [placeRevision,setPlaceRevision]=useState(0);
  const mapAreas=routes.filter(item=>item.center);
  const [areaPicker,setAreaPicker]=useState(false);
  const area = areaId ? mapAreas.find(item=>item.id===areaId) : mapAreas.length===1 ? mapAreas[0] : undefined;
  const [loaded, setLoaded] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => { void setupRiderAlertChannel().catch(() => {}); }, []);

  function apply(value: ActiveTrip) {
    setActivePkg(undefined);
    if (ride.current?.id === value.id && ride.current.version > value.version) return;
    const prevStatus = ride.current?.id === value.id ? ride.current.status : undefined;
    ride.current = value;
    setTrip(value);
    if (value.status !== 'requested') setQuickCancelOpen(false);
    setActiveRides(list=>[...list.filter(item=>item.id!==value.id),...(!['completed','cancelled'].includes(value.status)?[value]:[])]);
    if (prevStatus && prevStatus !== value.status) {
      if (value.status === 'assigned') {
        const who = value.pickupIdentity ? `${value.pickupIdentity.name} (${value.pickupIdentity.plate})` : screenText('uiYourDriver');
        alertRiderUpdate(screenText('uiDriverAcceptedYourRide'), t('driverComing',{who}));
      } else if (value.status === 'arrived') {
        alertRiderUpdate(screenText('uiDriverHasArrived'), t('meetPin'));
      } else if (value.status === 'completed') {
        alertRiderUpdate(screenText('uiRideCompleted'), t('finalTotal',{total:fare(value.fareMinor)}));
      }
    }
  }

  const refresh = useCallback(async (signal: AbortSignal) => {
    if (pending.current) return;
    const observed = ride.current;
    try {
      const active=await request<{trip:ActiveTrip|null;trips?:ActiveTrip[];maxRides?:number}>('trips/active',undefined,signal);
      if(signal.aborted||pending.current||ride.current!==observed)return;
      setActiveRides(active.trips??(active.trip?[active.trip]:[]));
      setMaxRides(active.maxRides??1);
      const recovered=uncertainQuote.current
        ? active.trips?.find(item=>item.quoteId===uncertainQuote.current) : undefined;
      if(!observed && recovered){
        uncertainQuote.current=undefined;
        additional.current=false;
        setConfirmPickupOpen(false);
        setError('');
        apply(recovered);
        setLoaded(true);
        setStale(false);
        return;
      }
      if(!observed && active.trip && !additional.current){
        apply(active.trip);
        setLoaded(true);
        setStale(false);
        return;
      }
      if (observed) {
        // Restore the selected trip before optional catalogue requests.
        if (!['completed', 'cancelled'].includes(observed.status) ||
          (observed.status==='completed' && ['card','lankaqr'].includes(observed.paymentMethod??'') && observed.paymentStatus!=='refunded')) {
          const latest=active.trips?.find(item=>item.id===observed.id)
            ?? await request<ActiveTrip>('trips/'+observed.id,undefined,signal);
          if(signal.aborted || pending.current || ride.current!==observed)return;
          apply(latest);
          setLoaded(true);
          setStale(false);
        }
      } else {
        const started = revision.current;
        const [available, reservations, vehicleCategories, paymentConfig, walletData, pubCfg, cardsData, pkgsData, promosData] = await Promise.all([
          request<Route[]>('routes', undefined, signal),
          request<Reservation[]>('schedules', undefined, signal).catch(()=>null),
          request<Category[]>('categories',undefined,signal).catch(()=>null),
          request<{cardEnabled:boolean;lankaQrEnabled?:boolean;provider?:string;lkrPerUsd?:number}>('payments/config',undefined,signal).catch(()=>null),
          request<{balanceMinor:number}>('wallet',undefined,signal).catch(()=>null),
          request<{announcementBanner?:string}>('config/public',undefined,signal).catch(()=>null),
          request<SavedCard[]>('cards',undefined,signal).catch(()=>null),
          request<RidePackage[]>('packages',undefined,signal).catch(()=>null),
          request<AvailablePromo[]>('promotions/available',undefined,signal).catch(()=>null),
        ]);
        if (!signal.aborted && !ride.current && !pending.current) {

          if (started===revision.current && reservations) setItems(reservations);
          setRoutes(available);
          if (walletData) setWalletBalanceMinor(walletData.balanceMinor ?? 0);
          if (pubCfg) setAnnouncementBanner(pubCfg.announcementBanner ?? '');
          if (cardsData) setSavedCards(cardsData);
          if (pkgsData) setPackages(pkgsData);
          if (promosData) setAvailablePromos(promosData);
          if(vehicleCategories)setCategories(vehicleCategories);
          if(paymentConfig)setPaymentCfg(paymentConfig);
        }
      }
      if (!signal.aborted) { setLoaded(true); setStale(false); }
    } catch { if (!signal.aborted) setStale(true); return false; }
  }, []);
  const retryRefresh=useForegroundRefresh(refresh, 'dispatch', !!trip && ['requested','assigned','arrived','in_progress'].includes(trip.status));
  // Keep secondary booking and payment choices fresh independently of pickup updates.
  const selectedRideId=trip?.id;
  const refreshChoices=useCallback(async(signal:AbortSignal)=>{
    const id=selectedRideId;
    if(!id||pending.current)return;
    const [available,vehicleCategories,paymentConfig,cardsData]=await Promise.all([
      request<Route[]>('routes',undefined,signal).catch(()=>null),
      request<Category[]>('categories',undefined,signal).catch(()=>null),
      request<{cardEnabled:boolean;lankaQrEnabled?:boolean;provider?:string;lkrPerUsd?:number}>('payments/config',undefined,signal).catch(()=>null),
      request<SavedCard[]>('cards',undefined,signal).catch(()=>null),
    ]);
    if(signal.aborted||pending.current||ride.current?.id!==id)return;
    if(available)setRoutes(available);
    if(vehicleCategories)setCategories(vehicleCategories);
    if(paymentConfig)setPaymentCfg(paymentConfig);
    if(cardsData)setSavedCards(cardsData);
  },[selectedRideId]);
  useForegroundRefresh(refreshChoices);

  async function action(work: () => Promise<void>) {
    if (pending.current) return;
    revision.current++; setError(''); pending.current = true; setBusy(true);
    try { await work(); notifySync('dispatch'); }
    catch (failure) { setError(failure instanceof Error ? failure.message : screenText('uiCouldNotUpdateYourRide')); }
    finally { pending.current = false; setBusy(false); retryRefresh(); }
  }
  function back(){
    if(busy)return;
    setError('');
    if(later){setLater(false);return;}
    if(quote){setQuote(undefined);setChooseCategory(!activePkg);return;}
    if(chooseCategory){setChooseCategory(false);return;}
    if(activePkg){setActivePkg(undefined);return;}
    if(areaId){setAreaId(undefined);setDraft(undefined);setAreaPicker(mapAreas.length>1);if(additional.current&&mapAreas.length<=1){additional.current=false;const first=activeRides[0];if(first)apply(first);}return;}
    setAreaPicker(false);
    if(additional.current){additional.current=false;const first=activeRides[0];if(first)apply(first);}
  }
  useEffect(()=>{
    if(!visible||trip||(!areaId&&!quote&&!areaPicker&&!chooseCategory))return;
    const subscription=BackHandler.addEventListener('hardwareBackPress',()=>{back();return true;});
    return()=>subscription.remove();
  },[visible,trip,activePkg,areaId,quote,later,areaPicker,busy,chooseCategory]);
  const planning=!trip&&(!!areaId||!!quote||areaPicker||chooseCategory);
  useEffect(()=>{
    if(!selection||!loaded)return;
    if(trip&&!['completed','cancelled'].includes(trip.status)){setError(screenText('uiFinishTheCurrentRideBeforeUsingA'));onSelectionHandled();return;}
    additional.current=false;ride.current=undefined;setTrip(undefined);setAreaPicker(false);
    setAreaId(selection.routeId);setQuote(undefined);setChooseCategory(false);setLater(false);setGuestName(undefined);
    setDraft(current=>{
      const sameArea=area?.id===selection.routeId;
      const previous=sameArea?current:undefined;
      return {pins:{...previous?.pins,[selection.key]:selection.point},stops:previous?.stops??[],
        labels:{...previous?.labels,[selection.key==='pickup'?'pickupLabel':'dropoffLabel']:selection.label}};
    });
    setPlaceRevision(value=>value+1);onSelectionHandled();
  },[selection,loaded]);
  useEffect(()=>{
    if(!rebook||!loaded)return;
    if(trip&&!['completed','cancelled'].includes(trip.status)){setError(screenText('uiFinishTheCurrentRideBeforeRebooking'));onRebookHandled();return;}
    const targetArea=rebook.routeId?mapAreas.find(a=>a.id===rebook.routeId):mapAreas[0];
    if(!targetArea){setError(t('outsideArea'));onRebookHandled();return;}
    const pkg=packages.find(p=>p.id===rebook.packageId);
    if(rebook.packageId&&!pkg){setError(t('packageUnavailable'));onRebookHandled();return;}
    additional.current=false;ride.current=undefined;setTrip(undefined);setAreaPicker(false);
    setAreaId(targetArea.id);setQuote(undefined);setChooseCategory(false);setLater(false);setGuestName(undefined);
    setActivePkg(pkg);if(pkg)setPreferredCategory(pkg.categoryCode);
    setDraft({pins:{pickup:rebook.pickup,dropoff:rebook.dropoff},stops:rebook.stops,labels:{pickupLabel:rebook.pickupLabel,dropoffLabel:rebook.dropoffLabel}});
    setPlaceRevision(value=>value+1);onRebookHandled();
  },[rebook,loaded]);
  function begin(){setError('');setGuestName(additional.current?'':undefined);setDraft(undefined);if(mapAreas.length===1)setAreaId(mapAreas[0].id);else setAreaPicker(true);}
  function compareFares(routeId:string,plan?:RideDraft){
    void action(async()=>{
      const prices=await request<Quote[]>(plan?'map-quotes':'quotes',{
        routeId,compare:true,...(plan?{packageId:activePkg?.id,...plan.pins,stops:plan.stops,pickupLabel:plan.labels.pickupLabel,dropoffLabel:plan.labels.dropoffLabel}:{}),
      });
      fareRequest.current={routeId,plan};
      setOffers(prices);setExpired(false);setPromo('');
      const best=prices.find(q=>q.categoryCode===preferredCategory)??prices[0];
      if(best){
        if(activePkg&&plan){
          if(!best.ridePackage||best.ridePackage.id!==activePkg.id)throw Error(t('packageUnavailable'));
          setActivePkg({...activePkg,...best.ridePackage});
        }
        if(scheduleNext){
          setScheduleNext(false);
          if(!best.schedule||guestName!==undefined)throw Error(t('scheduleUnavailable'));
          setLater(true);
        }
        setQuote(best);setPreferredCategory(best.categoryCode);setChooseCategory(false);}
      else{setQuote(undefined);setChooseCategory(true);}
    });
  }
  function selectVehicle(option:Quote){
    if(Date.parse(option.expiresAt)<=Date.now()){setExpired(true);return;}
    setError('');setQuote(option);setPromo(option.promotionCode??'');
    setPreferredCategory(option.categoryCode);setChooseCategory(false);
  }
  function applyDiscount(updated:Quote){
    setQuote(updated);
    setOffers(list=>list.map(item=>item.id===updated.id?updated:item));
  }
  // Preserve trip recovery and alerts on other tabs without mounting native maps.
  if (!visible) return null;
  const vehiclePicker=<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:10,paddingVertical:4}}>
    {categories.map((category, idx)=>{
      const option=offers.find(q=>q.categoryCode===category.code);
      if(!option)return null;
      const selected=quote?.categoryCode===category.code||(!quote&&preferredCategory===category.code);
      const disabled=busy||stale||expired||quote?.categoryCode===category.code;
      const liveEta = quoteNearby.find(d=>d.categoryCode===category.code)?.etaMinutes;
      const etaMins = liveEta ?? (category.code==='tuk'?2:category.code==='flex'?4:category.code==='xl'?7:Math.max(1,idx+2));
      return <VehicleCard key={category.code} category={category} option={option} selected={selected}
        disabled={disabled} etaMins={etaMins} onPress={()=>selectVehicle(option)} onInfo={()=>{selectVehicle(option);setBookingPanel('fare');}}/>;
    })}
  </ScrollView>;

  const quoteMapHeight = Math.max(300, Math.round(windowHeight * 0.45));

  return <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" bounces={false} contentContainerStyle={{flexGrow:1,backgroundColor:'#FBF9F4'}}>
    {/* Clean banners when needed */}
    {(!!announcementBanner || stale || !!error || (expired && (quote || chooseCategory))) && (
      <View style={{paddingHorizontal:14,paddingTop:8,paddingBottom:4,gap:6,backgroundColor:'#FBF9F4'}}>
        {!!announcementBanner&&<View style={{padding:11,borderRadius:12,backgroundColor:'#FFF4D6',borderWidth:1,borderColor:'#FFB82E'}}>
          <Text style={{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}}>{announcementBanner}</Text>
        </View>}
        {expired&&(quote||chooseCategory)&&<>
          <Text accessibilityRole="alert" style={styles.error}>{t('fareExpired')}</Text>
          {fareRequest.current&&<Button secondary icon="receipt" label={t('refreshPrices')} disabled={busy||stale}
            onPress={()=>{const last=fareRequest.current;if(last)compareFares(last.routeId,last.plan);}}/>}
        </>}
        {stale && <View accessibilityRole="alert" style={{flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:12,paddingVertical:8,borderRadius:12,backgroundColor:'#FFF4D6',borderWidth:1,borderColor:'#FFB82E'}}><View style={{width:8,height:8,borderRadius:4,backgroundColor:'#D97706'}}/><Text style={{flex:1,fontSize:13,color:'#92400E',fontFamily:'PlusJakartaSans_500Medium'}}>{t('stale')}</Text>
        <Pressable accessibilityRole="button" hitSlop={6} onPress={retryRefresh} style={{minHeight:44,justifyContent:'center'}}>
          <Text style={{fontWeight:'700',color:'#0B3F36'}}>{t('uiRetryNow')}</Text>
        </Pressable></View>}
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      </View>
    )}

    {!planning&&(activeRides.length>1||activeRides.length>0&&maxRides>1)&&<View style={{padding:14,gap:10}}>
      <View style={styles.card}>
        <Text style={styles.heading}>{t('activeRides')} · {activeRides.length}</Text>
        {activeRides.map(item=><Tile key={item.id} icon="car" title={item.guestName??t('myRide')} subtitle={locationLabel(item.dropoff,t('destinationPin'))+' · '+t(item.status)} disabled={busy} onPress={()=>{additional.current=false;apply(item);}}/>)}
        {trip&&activeRides.length<maxRides&&routes.length>0&&<Button secondary label={t('anotherPassenger')} disabled={busy||stale} onPress={()=>{additional.current=true;ride.current=undefined;setTrip(undefined);setQuote(undefined);setAreaId(undefined);setDraft(undefined);setChooseCategory(false);setLater(false);begin();}}/>}
      </View>
    </View>}

    {trip ? <View style={{flex:1,backgroundColor:'#FBF9F4'}}>
      {['requested','assigned','arrived','in_progress'].includes(trip.status)&&<TripMap
        trip={trip}
        stale={stale}
        mapType={mapType}
        onToggleMapType={()=>setMapType(m=>m==='standard'?'hybrid':'standard')}
        height={trip.status==='requested'?Math.max(420,Math.round(windowHeight*0.58)):270}
        onBookAnother={trip.status==='requested'&&activeRides.length<maxRides?()=>{additional.current=true;ride.current=undefined;setTrip(undefined);setQuote(undefined);setAreaId(undefined);setDraft(undefined);begin();}:undefined}
        onCancelQuick={trip.status==='requested'?()=>setQuickCancelOpen(true):undefined}
      />}
      <View key={trip.id+":"+(trip.dispatchRound??0)} style={{backgroundColor:'#FFFFFF',borderTopLeftRadius:24,borderTopRightRadius:24,marginTop:['requested','assigned','arrived','in_progress'].includes(trip.status)?-18:0,paddingHorizontal:18,paddingTop:16,paddingBottom:24,gap:13,shadowColor:'#0B3F36',shadowOffset:{width:0,height:-4},shadowOpacity:0.10,shadowRadius:14,elevation:8}}>
        {!!trip.dispatchRound && ['requested','assigned','arrived'].includes(trip.status) &&
          <View accessibilityLiveRegion="polite" style={{padding:14,borderRadius:14,backgroundColor:'#E0F1E8'}}>
            <Text style={[styles.body,{color:'#104B41'}]}>{t(trip.status==='requested'?'findingReplacement':'checkReplacement')}</Text>
          </View>}
        {trip.status === 'requested' && <View style={{gap:12}}>
          <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10}}>
            <Text style={{fontFamily:'Fraunces_700Bold',fontSize:20,color:'#0B3F36',flex:1}}>{screenText('uiSearchingNearbyDrivers')}</Text>
            <View style={{width:38,height:38,borderRadius:19,backgroundColor:'#FFF4D6',borderWidth:1,borderColor:'#FFB82E',alignItems:'center',justifyContent:'center'}}>
              <Icon name="search" size={18} color="#0B3F36"/>
            </View>
          </View>
          <View style={{flexDirection:'row',gap:6}}>
            {[0,1,2,3].map(seg=><View key={seg} style={{flex:1,height:5,borderRadius:99,backgroundColor:seg===0?'#0B3F36':seg===1?'#FFB82E':'#E4DEC9'}}/>)}
          </View>
          <SearchTimer trip={trip}/>
        </View>}

        {['assigned','arrived','in_progress'].includes(trip.status)&&<>
          <Text accessibilityRole="header" style={[styles.title,{fontSize:22}]}>{t(trip.status)}</Text>
          <TripSteps status={trip.status}/>
          <PickupCheck key={trip.id+':'+trip.status+':'+stale} trip={trip} stale={stale}/>
          <TripChat key={'chat:'+trip.id+':'+(trip.dispatchRound??0)} id={trip.id} round={trip.dispatchRound??0}/>
          <Safety key={'safety:'+trip.id} trip={trip} tripId={trip.id}/>
          <Button secondary icon="phone" label={screenText('voiceOptions')} disabled={busy||stale} onPress={()=>void action(async()=>{
            confirmRideCall(await request<RideCall>('trips/'+trip.id+'/call',{}));
          })}/>
        </>}
        {trip.pickupAt && <Text style={styles.body}>{screenText('copyScheduledAt')} {pickupTime(trip.pickupAt)}</Text>}
        {(trip.status==='assigned'||trip.status==='in_progress') && <TrafficEta key={trip.id+trip.status+trip.version} id={trip.id} phase={trip.status}/>}
        <RouteSummary pickup={trip.pickup} dropoff={trip.dropoff}/>
        {!!trip.categoryName&&<Text style={[styles.heading,{fontSize:16}]}>{trip.categoryName}</Text>}
        <PickupWait trip={trip} disabled={busy||stale}/>
        {!!trip.discountMinor&&<Text style={styles.body}>{t('originalFare')} {fare(trip.originalFareMinor??trip.fareMinor)} · {t('discount')} {fare(trip.discountMinor)}</Text>}
        {!!trip.waitingMinor&&<Text style={styles.body}>{t('waitIncluded')} · {fare(trip.waitingMinor)}</Text>}
        {!!trip.cancellationMinor&&<Text style={styles.body}>{t('cancellationFee')} · {fare(trip.cancellationMinor)} · {t('uncollected')}</Text>}

        {trip.guestName && <Text style={styles.body}>{screenText('copyRideFor')} {trip.guestName}</Text>}
        {trip.mapDetails?.stops?.map((p,i)=><Text key={i} style={styles.muted}>{screenText('copyStopAt')} {i+1} {screenText('copyPinAt')}{i<(trip.completedStops??0)?screenText('stopDone'):''}</Text>)}
        {trip.mapDetails && ['assigned','arrived','in_progress'].includes(trip.status) && <RouteEditor key={"route-editor:"+trip.id} trip={trip} disabled={busy||stale} applied={apply}/>}
        {['assigned','arrived','in_progress'].includes(trip.status) && <TripSharing key={'share:'+trip.id} id={trip.id}/>}
        {trip.paymentMethod==='card'&&trip.status!=='cancelled'&&<View style={{padding:13,borderRadius:14,backgroundColor:trip.paymentStatus==='paid'?'#E6F4EE':'#FBF9F4',borderWidth:1,borderColor:trip.paymentStatus==='paid'?'#A7DFC6':'#E4DEC9',gap:8}}>
          <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
            <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}]}>{screenText('uiCardPayment')}</Text>
            <View style={{paddingHorizontal:9,paddingVertical:3,borderRadius:99,backgroundColor:trip.paymentStatus==='paid'?'#D1FAE5':trip.paymentStatus==='refunded'?'#F3EFE4':'#FFF4D6'}}>
              <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:trip.paymentStatus==='paid'?'#0B3F36':trip.paymentStatus==='refunded'?'#145C4F':'#92400E'}}>{trip.paymentStatus==='paid'?t('receiptPaid'):trip.paymentStatus==='refunded'?t('receiptRefunded'):trip.paymentStatus==='failed'?t('receiptFailed'):screenText('uiPaymentDue')}</Text>
            </View>
          </View>
          {trip.paymentStatus!=='paid'&&trip.paymentStatus!=='refunded'&&<Button icon="wallet" label={`Pay ${fare(trip.fareMinor+(trip.tipMinor??0))} by Card`} disabled={busy||stale} onPress={()=>void action(async()=>{
            const session=await request<{checkoutUrl:string;status:string}>('payments/trips/'+trip.id+'/checkout',{});
            if(session.status!=='paid'&&session.checkoutUrl)await Linking.openURL(session.checkoutUrl);
          })}/>}
        </View>}
        {trip.paymentMethod==='lankaqr'&&trip.status!=='cancelled'&&<View style={{padding:13,borderRadius:14,backgroundColor:trip.paymentStatus==='paid'?'#E6F4EE':'#FBF9F4',borderWidth:1,borderColor:trip.paymentStatus==='paid'?'#A7DFC6':'#E4DEC9',gap:8}}>
          <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
            <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}]}>{screenText('uiLankaqrPayment')}</Text>
            <View style={{paddingHorizontal:9,paddingVertical:3,borderRadius:99,backgroundColor:trip.paymentStatus==='paid'?'#D1FAE5':'#FFF4D6'}}>
              <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:trip.paymentStatus==='paid'?'#0B3F36':'#92400E'}}>{trip.paymentStatus==='paid'?t('receiptPaid'):trip.paymentStatus==='refunded'?t('receiptRefunded'):trip.paymentStatus==='failed'?t('receiptFailed'):screenText('uiScanToPay')}</Text>
            </View>
          </View>
          {trip.paymentStatus!=='paid'&&trip.paymentStatus!=='refunded'&&<>
            {lankaQr?.tripId===trip.id && lankaQr.amountMinor===trip.fareMinor+(trip.tipMinor??0) && !stale ? <View style={{alignItems:'center',gap:6,paddingVertical:6}}>
              <Image source={{uri:'data:image/png;base64,'+lankaQr.qrImageBase64}} style={{width:210,height:210,borderRadius:12,backgroundColor:'#FFFFFF'}} resizeMode="contain"/>
              <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}]}>{fare(lankaQr.amountMinor)}</Text>
              <Text style={[styles.muted,{fontSize:11}]}>{screenText('copyBankPay')} {lankaQr.reference}</Text>
            </View> : <Button icon="qr" label={`Show LankaQR · ${fare(trip.fareMinor+(trip.tipMinor??0))}`} disabled={busy||stale} onPress={()=>void action(async()=>{
              const qr=await request<{reference:string;amountMinor:number;qrImageBase64:string}>('payments/trips/'+trip.id+'/lankaqr',{});
              setLankaQr({tripId:trip.id,reference:qr.reference,amountMinor:qr.amountMinor,qrImageBase64:qr.qrImageBase64});
            })}/>}
          </>}
        </View>}
        {trip.paymentMethod==='wallet'&&trip.status!=='cancelled'&&<View style={{padding:13,borderRadius:14,backgroundColor:'#E6F4EE',borderWidth:1,borderColor:'#A7DFC6',flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}]}>{'Yamu Cash'}</Text>
          <View style={{paddingHorizontal:9,paddingVertical:3,borderRadius:99,backgroundColor:'#D1FAE5'}}>
            <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}}>{screenText('uiPaid')}</Text>
          </View>
        </View>}
        {trip.status === 'completed' ? <Reveal pop duration={240}><View style={{borderRadius:18,backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#E4DEC9',overflow:'hidden',gap:0}}>
          <View style={{backgroundColor:'#0B3F36',padding:16,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12}}>
            <View style={{flexDirection:'row',alignItems:'center',gap:10,flex:1}}>
              <View style={{width:40,height:40,borderRadius:20,backgroundColor:'#10B981',alignItems:'center',justifyContent:'center'}}>
                <Icon name="check" size={20} color="#FFFFFF"/>
              </View>
              <View style={{flex:1}}>
                <Text style={{fontFamily:'Fraunces_700Bold',fontSize:18,color:'#FFFFFF'}}>{screenText('uiYouVeArrived')}</Text>
                <Text style={{fontFamily:'PlusJakartaSans_500Medium',fontSize:12,color:'rgba(255,255,255,0.82)'}}>{trip.paymentMethod==='card'?screenText('flowCard'):trip.paymentMethod==='lankaqr'?'LankaQR':trip.paymentMethod==='wallet'?'Yamu Cash':t('cash')} {screenText('copyDoneStatus')}</Text>
              </View>
            </View>
            <View style={{alignItems:'flex-end'}}>
              <Text style={{fontFamily:'Fraunces_800ExtraBold',fontSize:18,color:'#FFB82E'}}>{fare(trip.fareMinor+(trip.tipMinor??0))}</Text>
              {!!trip.tipMinor&&<Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:11,color:'#A7DFC6'}}>{screenText('copyIncludes')} {fare(trip.tipMinor)} {screenText('copyTipAmount')}</Text>}
            </View>
          </View>
          {trip.pickupIdentity&&<View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,paddingHorizontal:14,paddingVertical:11,backgroundColor:'#FFFFFF',borderBottomWidth:1,borderColor:'#F3EFE4'}}>
            <View style={{flexDirection:'row',alignItems:'center',gap:9,flex:1}}>
              <View style={{width:36,height:36,borderRadius:18,backgroundColor:'#F3EFE4',alignItems:'center',justifyContent:'center'}}>
                <Text style={{fontFamily:'Fraunces_700Bold',fontSize:15,color:'#0B3F36'}}>{trip.pickupIdentity.name.slice(0,1).toUpperCase()}</Text>
              </View>
              <View style={{flex:1}}>
                <Text numberOfLines={1} style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',fontSize:14}]}>{trip.pickupIdentity.name}</Text>
                <Text numberOfLines={1} style={[styles.muted,{fontSize:12}]}>{trip.pickupIdentity.colour} {trip.pickupIdentity.vehicle}</Text>
              </View>
            </View>
            <View style={{paddingHorizontal:9,paddingVertical:4,borderRadius:8,backgroundColor:'#FFF4D6',borderWidth:1,borderColor:'#FFB82E'}}>
              <Text style={{fontFamily:'JetBrainsMono_700Bold',fontSize:12,color:'#0B3F36'}}>{trip.pickupIdentity.plate}</Text>
            </View>
          </View>}
          <View style={{padding:14,gap:12}}>
            <FareReceipt trip={trip} />
            <Rating tipEditable={canEditTip(trip)} key={trip.id} id={trip.id} initialTip={trip.tipMinor??0} onTip={tipMinor=>{
              if(ride.current?.id===trip.id)apply({...ride.current,tipMinor});
            }} />
          </View>
        </View></Reveal> :
          <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:8}}>
            <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}]}>{fare(trip.fareMinor)} · {trip.paymentMethod==='card'?screenText('flowCard'):trip.paymentMethod==='lankaqr'?'LankaQR':trip.paymentMethod==='wallet'?'Yamu Cash':t('cash')}</Text>
            {['requested','assigned','arrived','in_progress'].includes(trip.status)&&trip.paymentStatus!=='paid'&&trip.paymentMethod!=='wallet'&&<Pressable accessibilityRole="button" disabled={busy||stale} onPress={()=>setInRidePayModal(true)}
              style={({pressed})=>({flexDirection:'row',alignItems:'center',gap:5,paddingHorizontal:11,paddingVertical:6,borderRadius:99,backgroundColor:'#E6F4EE',borderWidth:1,borderColor:'#A7DFC6',opacity:pressed||busy?0.7:1})}>
              <Icon name="wallet" size={13} color="#0B3F36"/>
              <Text style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}}>{screenText('uiChangePayment')}</Text>
            </Pressable>}
          </View>}
        {inRidePayModal&&['requested','assigned','arrived','in_progress'].includes(trip.status)&&trip.paymentStatus!=='paid'&&<Modal transparent animationType="none" onRequestClose={()=>{if(!busy)setInRidePayModal(false);}}>
          <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={{flex:1,backgroundColor:'rgba(11,63,54,.48)',justifyContent:'flex-end'}}>
            <SafeAreaView edges={['bottom']} accessibilityViewIsModal style={{maxHeight:'92%',backgroundColor:'#FFFFFF',borderTopLeftRadius:24,borderTopRightRadius:24,padding:18}}>
              <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,marginBottom:8}}>
                <Text accessibilityRole="header" style={styles.heading}>{screenText('uiSwitchPaymentMethod')}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={t('closeBookingPanel')} disabled={busy} onPress={()=>setInRidePayModal(false)}
                  style={{width:36,height:36,borderRadius:18,backgroundColor:'#F3EFE4',alignItems:'center',justifyContent:'center'}}><Icon name="close" size={18} color="#0B3F36"/></Pressable>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:10,paddingBottom:12}}>
                {([
                  {id:'cash',title:screenText('flowCash'),subtitle:screenText('flowPayDriverDirectlyAtDropoff'),icon:'cash',enabled:true,badge:screenText('flowActive')},
                  {id:'card',title:savedCards[0]?`Card · ${savedCards[0].brand} •••• ${savedCards[0].last4}`:screenText('flowCard'),subtitle:savedCards[0]?savedCards[0].holderName:screenText('flowAddAVisaOrMastercardBelowTo'),icon:'wallet',enabled:paymentCfg.cardEnabled&&savedCards.length>0,badge:savedCards.length>0&&paymentCfg.cardEnabled?screenText('flowActive'):!paymentCfg.cardEnabled?screenText('flowUnavailable'):screenText('uiAddCard')},
                  {id:'lankaqr',title:'LankaQR',subtitle:paymentCfg.lankaQrEnabled?screenText('flowScanPayWithAnySriLankanBank'):screenText('flowActivatingOnceMerchantKeysAreAdded'),icon:'qr',enabled:!!paymentCfg.lankaQrEnabled,badge:paymentCfg.lankaQrEnabled?screenText('flowActive'):screenText('flowKeysPending')},
                ] as const).map(method=>{
                  const selected=(trip.paymentMethod??'cash')===method.id;
                  return <Pressable key={method.id} accessibilityRole="button" disabled={!method.enabled||busy}
                    onPress={()=>void action(async()=>{
                      const updated=await request<ActiveTrip>('trips/'+trip.id+'/payment-method',{paymentMethod:method.id});
                      if(method.id!=='lankaqr')setLankaQr(undefined);
                      apply(updated);
                      setInRidePayModal(false);
                    })}
                    style={{flexDirection:'row',alignItems:'center',gap:12,paddingVertical:14,borderBottomWidth:1,borderColor:'#F3EFE4',opacity:method.enabled?1:0.55}}>
                    <View style={{width:20,height:20,borderRadius:10,borderWidth:1.8,borderColor:selected?'#0B3F36':'#C9BFA8',backgroundColor:selected?'#0B3F36':'transparent',alignItems:'center',justifyContent:'center'}}>
                      {selected&&<Icon name="check" size={11} color="#FFB82E"/>}
                    </View>
                    <View style={{width:36,height:36,borderRadius:10,backgroundColor:'#F3EFE4',alignItems:'center',justifyContent:'center'}}>
                      <Icon name={method.icon as IconName} size={18} color="#0B3F36"/>
                    </View>
                    <View style={{flex:1,minWidth:0}}>
                      <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:14.5,color:'#102A26'}}>{method.title}</Text>
                      <Text style={{fontSize:12,color:'#546E68'}}>{method.subtitle}</Text>
                    </View>
                  </Pressable>;
                })}
                <SavedCards cards={savedCards} onChange={setSavedCards} mode="rider" onCardAdded={()=>{
                  if(paymentCfg.cardEnabled){
                    void action(async()=>{
                      const updated=await request<ActiveTrip>('trips/'+trip.id+'/payment-method',{paymentMethod:'card'});
                      setLankaQr(undefined);
                      apply(updated);
                      setInRidePayModal(false);
                    });
                  }
                }}/>
                {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
              </ScrollView>
            </SafeAreaView>
          </KeyboardAvoidingView>
        </Modal>}
        {!stale && ['assigned','arrived','in_progress'].includes(trip.status) && (trip.driverLocation
          ? <DriverPosition key={"driver-position:"+trip.id} point={trip.driverLocation} />
          : <Text style={styles.muted}>{screenText('uiDriverLocationUnavailableTripUpdatesWillStill')}</Text>)}
        {trip.status === 'cancelled' && !!trip.cancellationReason && <Text style={styles.body}>{trip.cancellationReason === screenText('uiNoDriverAvailable')
          ? screenText('uiNoDriverAcceptedInTimeYouCan') : 'Reason · ' + trip.cancellationReason}</Text>}
        {['requested','assigned','arrived'].includes(trip.status) && <CancelRide key={trip.id + trip.status} initiallyOpen={quickCancelOpen}
          cancellationMinor={trip.status==='arrived'?trip.pickupPolicy?.cancel_minor??0:0} disabled={busy || stale} cancel={reason => void action(async () => apply(await request<ActiveTrip>('trips/' + trip.id + '/cancel', { reason })))} />}
        {['completed','cancelled'].includes(trip.status) && <Button icon="car" label={t('anotherRide')} onPress={() => { additional.current=false; ride.current = undefined; setLater(false); setTrip(undefined); setQuote(undefined); setAreaId(undefined); setDraft(undefined); }} />}
      </View>
    </View> : quote ? <View style={{flex:1,backgroundColor:'#FBF9F4'}}>
      {/* FULL-BLEED ROUTE MAP FOR VEHICLE CAROUSEL */}
      {!later&&quote.encodedPolyline&&area?.center&&draft?.pins.pickup&&draft.pins.dropoff&&<View style={{position:'relative'}}>
        <GoogleMap fullBleed center={area.center} pickup={draft.pins.pickup} dropoff={draft.pins.dropoff} stops={draft.stops}
          route={decodeRoute(quote.encodedPolyline)} nearbyDrivers={quoteNearby} categoryCode={quote.categoryCode} fitRoute height={quoteMapHeight}
          mapType={mapType} onToggleMapType={()=>setMapType(m=>m==='standard'?'hybrid':'standard')} mapToggleBottom={24}/>
        {/* Top floating Back (left) | Pickup badge (center) | Ongoing (right) */}
        <View pointerEvents="box-none" style={{position:'absolute',top:14,left:14,right:14,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('back')} disabled={busy} onPress={back}
            style={{width:42,height:42,borderRadius:21,backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'rgba(11,63,54,0.12)',alignItems:'center',justifyContent:'center',shadowColor:'#0B3F36',shadowOpacity:0.16,shadowRadius:6,elevation:4}}>
            <View style={{transform:[{rotate:'180deg'}]}}><Icon name="arrow" size={20} color="#0B3F36"/></View>
          </Pressable>
          <View style={{flexDirection:'row',alignItems:'center',gap:6,paddingRight:12,paddingLeft:4,paddingVertical:4,borderRadius:999,backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'rgba(11,63,54,0.12)',maxWidth:'64%',shadowColor:'#0B3F36',shadowOpacity:0.14,shadowRadius:6,elevation:4}}>
            <View style={{paddingHorizontal:10,paddingVertical:5,borderRadius:999,backgroundColor:'#0B3F36'}}><Text style={{color:'#FFFFFF',fontSize:11,fontFamily:'PlusJakartaSans_700Bold'}}>{screenText('uiPickup')}</Text></View>
            <Text numberOfLines={1} style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:'#102A26',flexShrink:1}}>{locationLabel(quote.pickup,'Your location')}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={screenText('uiOngoingTrips')} onPress={()=>setOngoingModal(true)}
            style={{width:42,height:42,borderRadius:21,backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'rgba(11,63,54,0.12)',alignItems:'center',justifyContent:'center',shadowColor:'#0B3F36',shadowOpacity:0.16,shadowRadius:6,elevation:4}}>
            <OngoingRiderIcon/>
          </Pressable>
        </View>
        {/* Bottom-center Drop pill above sheet */}
        <View pointerEvents="box-none" style={{position:'absolute',bottom:24,left:14,right:72,flexDirection:'row',alignItems:'center',gap:6}}>
          <View style={{flexDirection:'row',alignItems:'center',gap:6,paddingRight:12,paddingLeft:4,paddingVertical:4,borderRadius:999,backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'rgba(11,63,54,0.12)',maxWidth:'92%',shadowColor:'#0B3F36',shadowOpacity:0.14,shadowRadius:6,elevation:4}}>
            <View style={{paddingHorizontal:10,paddingVertical:5,borderRadius:999,backgroundColor:'#FF6B4A'}}><Text style={{color:'#FFFFFF',fontSize:11,fontFamily:'PlusJakartaSans_700Bold'}}>{screenText('uiDrop')}</Text></View>
            <Text numberOfLines={1} style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:'#102A26',flexShrink:1}}>{locationLabel(quote.dropoff,screenText('flowDestination'))}</Text>
          </View>
        </View>
      </View>}

      {/* CRISP VEHICLE CAROUSEL & BOOK NOW SHEET */}
      <View style={{flex:1,backgroundColor:'#FFFFFF',borderTopLeftRadius:22,borderTopRightRadius:22,marginTop:!later&&quote.encodedPolyline?-14:0,paddingHorizontal:14,paddingTop:14,paddingBottom:20,gap:12,shadowColor:'#0B3F36',shadowOffset:{width:0,height:-4},shadowOpacity:0.10,shadowRadius:14,elevation:8}}>
        {(!quote.encodedPolyline||later)&&<View style={{flexDirection:'row',alignItems:'center',gap:10}}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('back')} disabled={busy} onPress={back}
            style={{width:38,height:38,borderRadius:19,backgroundColor:'#F3EFE4',alignItems:'center',justifyContent:'center'}}>
            <View style={{transform:[{rotate:'180deg'}]}}><Icon name="arrow" size={18} color="#0B3F36"/></View>
          </Pressable>
          <Text accessibilityRole="header" style={[styles.heading,{flex:1}]}>{later?t('schedule'):t('confirm')}</Text>
        </View>}
        {activePkg?<View style={{gap:6}}>
          <Text style={styles.heading}>{activePkg.name}</Text>
          <Text style={styles.muted}>{packageTerms(activePkg)}</Text>
          <View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap',justifyContent:'space-between',gap:8}}>
            <Text style={styles.heading}>{fare(quote.fareMinor)}</Text>
            <Button secondary icon="receipt" label={t('fareDetails')} onPress={()=>setBookingPanel('fare')}/>
          </View>
          {!later&&guestName===undefined&&!quote.discountMinor&&quote.schedule&&<Button secondary icon="clock" label={t('bookLater')} disabled={busy||stale||expired} onPress={()=>setLater(true)}/>}
        </View>:!later&&vehiclePicker}

        {/* Clean 3-Cell Horizontal Utility Bar: Payment | Add Note | Add Promo */}
        {!later&&<View style={{flexDirection:'row',borderRadius:12,borderWidth:1,borderColor:'#E4DEC9',backgroundColor:'#FBF9F4',overflow:'hidden'}}>
          <Pressable accessibilityRole="button" onPress={()=>setBookingPanel('payment')} style={{flex:1.18,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:7,paddingVertical:11,paddingHorizontal:8,borderRightWidth:1,borderColor:'#E4DEC9'}}>
            <Icon name={paymentMethod==='lankaqr'?'qr':paymentMethod==='card'||paymentMethod==='wallet'?'wallet':'cash'} size={17} color="#0B3F36"/>
            <View style={{flexShrink:1}}>
              <Text numberOfLines={1} style={{fontSize:12.5,fontFamily:'PlusJakartaSans_700Bold',color:'#102A26'}}>{paymentMethod==='card'?(savedCards[0]?`•••• ${savedCards[0].last4}`:screenText('flowCard')):paymentMethod==='lankaqr'?'LankaQR':paymentMethod==='wallet'?screenText('flowWallet'):t('cash')}</Text>
              {paymentMethod==='card'&&savedCards[0]&&<Text numberOfLines={1} style={{fontSize:10.5,color:'#546E68'}}>{savedCards[0].holderName}</Text>}
            </View>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={()=>setBookingPanel('note')} style={{flex:0.88,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:5,paddingVertical:11,paddingHorizontal:8,borderRightWidth:1,borderColor:'#E4DEC9'}}>
            <Icon name="message" size={16} color="#0B3F36"/>
            <Text numberOfLines={1} style={{fontSize:12.5,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36'}}>{driverNote?screenText('uiNote'):screenText('uiAdd')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={()=>setBookingPanel('promo')} style={{flex:1.14,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:5,paddingVertical:11,paddingHorizontal:8}}>
            <Icon name="zap" size={15} color="#0B3F36"/>
            <Text numberOfLines={1} style={{fontSize:12.5,fontFamily:'PlusJakartaSans_700Bold',color:quote.promotionCode?'#0E9F6E':'#0B3F36'}}>{quote.promotionCode?`${quote.promotionCode} ✓`:screenText('uiAddPromo')}</Text>
          </Pressable>
        </View>}
        {!!quote.discountMinor&&!later&&<Text style={[styles.muted,{fontSize:12,color:'#0E9F6E',fontFamily:'PlusJakartaSans_700Bold',textAlign:'center'}]}>{t('discount')} {fare(quote.discountMinor)} {screenText('copyDiscountUsed')}{quote.promotionCode})</Text>}

        {/* BOOKING PANELS: Payments | Promotions */}
        {bookingPanel&&(bookingPanel==='payment'||bookingPanel==='promo')&&<Modal transparent animationType="none" onRequestClose={()=>{if(!busy)setBookingPanel(undefined);}}>
          <SafeAreaView edges={['top','bottom']} style={{flex:1,backgroundColor:'#FBF9F4'}}>
            <View style={{flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:14,paddingVertical:12,backgroundColor:'#FFFFFF',borderBottomWidth:1,borderColor:'#E4DEC9'}}>
              <Pressable accessibilityRole="button" accessibilityLabel={t('closeBookingPanel')} disabled={busy} onPress={()=>setBookingPanel(undefined)}
                style={{width:38,height:38,borderRadius:19,alignItems:'center',justifyContent:'center'}}>
                <View style={{transform:[{rotate:'180deg'}]}}><Icon name="arrow" size={20} color="#0B3F36"/></View>
              </Pressable>
              <Text accessibilityRole="header" style={[styles.heading,{fontSize:18.5}]}>
                {bookingPanel==='payment'?screenText('flowPayments'):screenText('flowPromotions')}
              </Text>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{paddingBottom:24}}>
              {bookingPanel==='payment'?<>
                <View style={{paddingHorizontal:18,paddingVertical:10,backgroundColor:'#F3EFE4'}}>
                  <Text style={{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36',letterSpacing:0.4}}>{screenText('uiPersonal')}</Text>
                </View>
                <View style={{paddingHorizontal:18,backgroundColor:'#FFFFFF'}}>
                  {([
                    {id:'cash',title:screenText('flowCash'),subtitle:screenText('flowPayDriverDirectlyAtDropoff'),icon:'cash',enabled:true,badge:''},
                    {id:'card',title:savedCards[0]?`•••• ${savedCards[0].last4}`:screenText('flowCard'),subtitle:savedCards[0]?savedCards[0].holderName:screenText('flowAddAVisaOrMastercardBelowTo'),icon:'wallet',enabled:paymentCfg.cardEnabled&&savedCards.length>0,badge:savedCards[0]?.brand??''},
                    {id:'wallet',title:`Yamu Cash ${fare(walletBalanceMinor)}`,subtitle:walletBalanceMinor>=(quote?.fareMinor??0)&&walletBalanceMinor>0?screenText('flowInstantWalletPay'):`Need ${fare(quote?.fareMinor??0)}`,icon:'wallet',enabled:walletBalanceMinor>0&&walletBalanceMinor>=(quote?.fareMinor??0),badge:screenText('flowNew')},
                    {id:'lankaqr',title:screenText('flowPayWithLankaqr'),subtitle:paymentCfg.lankaQrEnabled?screenText('flowScanWithAnySriLankanBankApp'):screenText('flowActivatingOnceMerchantKeysAreAdded'),icon:'qr',enabled:!!paymentCfg.lankaQrEnabled,badge:''},
                  ] as const).map(method=>{
                    const selected=paymentMethod===method.id;
                    return <Pressable key={method.id} accessibilityRole="button" disabled={!method.enabled}
                      onPress={()=>{setPaymentMethod(method.id);setBookingPanel(undefined);}}
                      style={{flexDirection:'row',alignItems:'center',gap:13,paddingVertical:16,borderBottomWidth:1,borderColor:'#F3EFE4',opacity:method.enabled?1:0.5}}>
                      <View style={{width:21,height:21,borderRadius:11,borderWidth:1.8,borderColor:selected?'#0B3F36':'#C9BFA8',backgroundColor:selected?'#0B3F36':'transparent',alignItems:'center',justifyContent:'center'}}>
                        {selected&&<Icon name="check" size={11} color="#FFB82E"/>}
                      </View>
                      <View style={{width:36,height:28,borderRadius:8,backgroundColor:method.id==='card'&&savedCards[0]?.brand==='Visa'?'#0B3F36':method.id==='cash'?'#E6F4EE':'#F3EFE4',alignItems:'center',justifyContent:'center'}}>
                        <Icon name={method.icon as IconName} size={17} color={method.id==='card'&&savedCards[0]?.brand==='Visa'?'#FFB82E':method.id==='cash'?'#0E9F6E':'#0B3F36'}/>
                      </View>
                      <View style={{flex:1,minWidth:0}}>
                        <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:15,color:'#102A26'}}>{method.title}</Text>
                        <Text style={{fontSize:12,color:'#546E68'}}>{method.subtitle}</Text>
                      </View>
                      {method.id==='wallet'&&<View style={{paddingHorizontal:9,paddingVertical:3,borderRadius:99,backgroundColor:'#FF6B4A'}}>
                        <Text style={{fontSize:10.5,fontFamily:'PlusJakartaSans_700Bold',color:'#FFFFFF'}}>{screenText('flowNew')}</Text>
                      </View>}
                    </Pressable>;
                  })}
                  <View style={{paddingTop:6}}>
                    <SavedCards cards={savedCards} onChange={setSavedCards} mode="rider" onCardAdded={()=>{setPaymentMethod('card');}}/>
                  </View>
                </View>
              </>:<>
                {/* Promotions Banner + Cards (Yamu Gold + Warm Ivory) */}
                <View style={{padding:16,backgroundColor:'#FFFFFF',borderBottomWidth:1,borderColor:'#E4DEC9'}}>
                  <View style={{padding:15,borderRadius:16,backgroundColor:'#FFB82E',gap:12}}>
                    <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:14,color:'#0B3F36'}}>{screenText('uiAddOrSelectYourPromoCodesHere')}</Text>
                    <View style={{flexDirection:'row',gap:8,alignItems:'center',backgroundColor:'#FFFFFF',borderRadius:10,paddingLeft:12,paddingRight:6,paddingVertical:5}}>
                      <TextInput accessibilityLabel={t('promo')} style={{flex:1,minHeight:38,fontSize:14,color:'#102A26'}} placeholder={screenText('uiEnterPromoCode')} placeholderTextColor="#7C948E" value={promo} onChangeText={setPromo} autoCapitalize="characters" maxLength={24} editable={!busy}/>
                      <Pressable disabled={busy||stale||!promo.trim()} onPress={()=>void action(async()=>{const applied=await request<Partial<Quote>>('promotions/preview',{quoteId:quote.id,code:promo});applyDiscount({...quote,...applied});setBookingPanel(undefined);})}
                        style={{paddingHorizontal:16,paddingVertical:9,borderRadius:8,backgroundColor:'#0B3F36',opacity:!promo.trim()?0.5:1}}>
                        <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:13,color:'#FFB82E'}}>{screenText('uiAdd')}</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
                <View style={{backgroundColor:'#FBF9F4',padding:16,gap:12,minHeight:360}}>
                  {!!quote.discountMinor&&<Button secondary label={t('removePromo')} disabled={busy||stale} onPress={()=>void action(async()=>{const applied=await request<Partial<Quote>>('promotions/preview',{quoteId:quote.id,code:null});applyDiscount({...quote,...applied});setPromo('');})}/>}
                  {availablePromos.filter(p=>!p.categoryCode||p.categoryCode===quote.categoryCode).map(p=>{
                    const applied=quote.promotionCode===p.code;
                    const title=p.fixedMinor>0?`${fare(p.fixedMinor)} OFF on Yamu Rides`:`${p.percent}% OFF on Yamu Rides`;
                    return <View key={p.code} style={{padding:16,borderRadius:14,backgroundColor:'#FFFFFF',borderWidth:1,borderColor:applied?'#0B3F36':'#E4DEC9',shadowColor:'#0B3F36',shadowOpacity:0.05,shadowRadius:8,elevation:2,gap:8}}>
                      <Text style={{fontFamily:'Fraunces_700Bold',fontSize:15,color:'#0B3F36'}}>{title}</Text>
                      <Text style={[styles.muted,{fontSize:12.5}]}>{p.firstRide?screenText('flowValidOnYourFirstYamuRide'):screenText('flowExclusiveYamuSriLankaRiderPromotion')}</Text>
                      <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:4}}>
                        <Text style={{fontFamily:'JetBrainsMono_700Bold',fontSize:14,color:'#0B3F36'}}>{p.code}</Text>
                        <Pressable disabled={busy||stale} onPress={()=>void action(async()=>{
                          const nextCode=applied?null:p.code;
                          const res=await request<Partial<Quote>>('promotions/preview',{quoteId:quote.id,code:nextCode});
                          applyDiscount({...quote,...res});setPromo(nextCode??'');setBookingPanel(undefined);
                        })} style={{paddingHorizontal:20,paddingVertical:7,borderRadius:999,borderWidth:1.2,borderColor:'#0B3F36',backgroundColor:applied?'#0B3F36':'#FFFFFF'}}>
                          <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:12.5,color:applied?'#FFB82E':'#0B3F36'}}>{applied?screenText('flowApplied'):screenText('flowApply')}</Text>
                        </Pressable>
                      </View>
                    </View>;
                  })}
                  {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
                </View>
              </>}
            </ScrollView>
          </SafeAreaView>
        </Modal>}

        {/* ADD NOTE / FARE DETAILS BOTTOM SHEET */}
        {bookingPanel&&(bookingPanel==='note'||bookingPanel==='fare'||bookingPanel==='options')&&<Modal transparent animationType="none" onRequestClose={()=>{if(!busy)setBookingPanel(undefined);}}>
          <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={{flex:1,backgroundColor:'rgba(11,63,54,.48)',justifyContent:'flex-end'}}>
            <SafeAreaView edges={['bottom']} accessibilityViewIsModal style={{maxHeight:'88%',backgroundColor:'#FFFFFF',borderTopLeftRadius:22,borderTopRightRadius:22,padding:20}}>
              <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,marginBottom:10}}>
                <Text accessibilityRole="header" style={[styles.heading,{fontSize:19}]}>
                  {bookingPanel==='note'?screenText('flowAddNoteForDriver'):bookingPanel==='fare'?t('fareDetails'):t('bookingOptions')}
                </Text>
                <Pressable accessibilityRole="button" accessibilityLabel={t('closeBookingPanel')} disabled={busy}
                  onPress={()=>setBookingPanel(undefined)}
                  style={{width:34,height:34,borderRadius:17,alignItems:'center',justifyContent:'center',backgroundColor:'#F3EFE4'}}><Icon name="close" size={16} color="#0B3F36"/></Pressable>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:12,paddingBottom:8}}>
                {bookingPanel==='note'?<>
                  <Text style={[styles.body,{fontSize:15}]}>{screenText('uiSendASpecialNoteToYourDriver')}</Text>
                  <TextInput style={{minHeight:58,borderRadius:12,backgroundColor:'#FBF9F4',borderWidth:1,borderColor:'#D5CCB6',paddingHorizontal:14,paddingVertical:12,fontSize:15,color:'#102A26'}} placeholder={screenText('uiTypeYourNoteHereEGNear')} placeholderTextColor="#7C948E" value={driverNote} onChangeText={setDriverNote} maxLength={120}/>
                  <View style={{flexDirection:'row',alignItems:'center',gap:8,marginTop:4}}>
                    <Icon name="phone" size={16} color="#0B3F36"/>
                    <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:14.5,color:'#0B3F36'}}>{screenText('uiSecondaryMobileNumberOptional')}</Text>
                  </View>
                  <TextInput style={{minHeight:48,borderRadius:12,backgroundColor:'#FBF9F4',borderWidth:1,borderColor:'#D5CCB6',paddingHorizontal:14,fontSize:15,color:'#102A26'}} keyboardType="phone-pad" placeholder="+94 77 ..." placeholderTextColor="#7C948E" value={secondaryPhone} onChangeText={setSecondaryPhone} maxLength={16}/>
                  <Text style={[styles.muted,{fontSize:12.5}]}>{screenText('uiTheDriverWillCallThisNumberIf')}</Text>
                  <Pressable onPress={()=>setBookingPanel(undefined)} style={({pressed})=>({minHeight:50,borderRadius:999,backgroundColor:'#FFB82E',alignItems:'center',justifyContent:'center',marginTop:6,opacity:pressed?0.85:1})}>
                    <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:15,color:'#0B3F36'}}>{screenText('uiDone')}</Text>
                  </Pressable>
                </>:<>
                  {quote.meters != null && <Text style={styles.muted}>{(quote.meters/1000).toFixed(2)} km {t(quote.distanceSource==='road'?'roadLabel':'estimatedLabel')} · {activePkg?fare(quote.baseMinor!)+' · '+packageTerms(activePkg):t(quote.pricingMode==='tiered'?'tierLabel':'baseLabel',{km:quote.firstKmIncluded??1,base:fare(quote.baseMinor!),rate:fare(quote.perKmMinor!)})}</Text>}
                  {quote.durationSeconds!=null && <Text style={styles.muted}>{t('travelTime')} · {Math.ceil(quote.durationSeconds/60)} {t('minuteUnit')}</Text>}
                  {!!quote.stops?.length && <Text style={styles.body}>{t('viaCount',{count:quote.stops.length})}</Text>}
                  <Text style={[styles.heading,{fontSize:18}]}>{fare(quote.fareMinor)} · {paymentMethod.toUpperCase()}</Text>
                  <Text style={styles.muted}>{t('validUntilLabel',{time:new Date(quote.expiresAt).toLocaleTimeString()})}</Text>
                  {guestName === undefined && !quote.discountMinor && quote.schedule && <Button icon="clock" secondary label={t('bookLater')} disabled={busy || stale} onPress={()=>{setBookingPanel(undefined);setLater(true);}}/>}
                </>}
                {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
              </ScrollView>
            </SafeAreaView>
          </KeyboardAvoidingView>
        </Modal>}

        {/* CONFIRM PICKUP MODAL (Deep Ceylon Teal Confirm CTA) */}
        {confirmPickupOpen&&<Modal transparent animationType="none" onRequestClose={()=>{if(!busy)setConfirmPickupOpen(false);}}>
          <SafeAreaView edges={['top','bottom']} style={{flex:1,backgroundColor:'#FBF9F4'}}>
            <View style={{flex:1,position:'relative'}}>
              {draft?.pins.pickup&&<GoogleMap fullBleed center={draft.pins.pickup} pickup={draft.pins.pickup} height={Math.max(440, Math.round(windowHeight*0.64))} mapType={mapType} onToggleMapType={()=>setMapType(m=>m==='standard'?'hybrid':'standard')} mapToggleBottom={74} showCenterPin centerPinTone="teal" centerPinLabel={screenText('uiYourUsualPickup')} />}
              <Pressable accessibilityRole="button" accessibilityLabel={t('back')} onPress={()=>setConfirmPickupOpen(false)} style={{position:'absolute',left:14,bottom:16,width:44,height:44,borderRadius:22,backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'rgba(11,63,54,0.12)',alignItems:'center',justifyContent:'center',shadowColor:'#0B3F36',shadowOpacity:0.2,shadowRadius:6,elevation:5}}>
                <View style={{transform:[{rotate:'180deg'}]}}><Icon name="arrow" size={20} color="#0B3F36"/></View>
              </Pressable>
            </View>
            <View style={{backgroundColor:'#FFFFFF',borderTopLeftRadius:24,borderTopRightRadius:24,marginTop:-14,padding:20,gap:15,shadowColor:'#0B3F36',shadowOffset:{width:0,height:-6},shadowOpacity:0.12,shadowRadius:14,elevation:8}}>
              <Text style={{fontFamily:'Fraunces_700Bold',fontSize:22,color:'#0B3F36'}}>{screenText('uiConfirmPickup')}</Text>
              <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
                <View style={{width:34,height:34,borderRadius:17,backgroundColor:'#E6F4EE',alignItems:'center',justifyContent:'center'}}><Icon name="mapPin" size={17} color="#0B3F36"/></View>
                <Text numberOfLines={2} style={{flex:1,fontFamily:'PlusJakartaSans_500Medium',fontSize:15,color:'#102A26'}}>{locationLabel(quote.pickup,'Your location')}</Text>
              </View>
              {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
              <Pressable disabled={expired||busy||stale} onPress={()=>void action(async()=>{
                uncertainQuote.current=quote.id;
                let booked: ActiveTrip;
                try {
                  booked=await request<ActiveTrip>('trips', { quoteId: quote.id, guestName: guestName?.trim() || undefined, additionalRide:additional.current, discountMinor:quote.discountMinor??0, paymentMethod });
                } catch (failure) {
                  const status=(failure as {status?:number})?.status;
                  if (status && status < 500) {
                    uncertainQuote.current=undefined;
                    throw failure;
                  }
                  // Check the original quote before allowing another booking.
                  setConfirmPickupOpen(false);
                  setStale(true);
                  return;
                }
                uncertainQuote.current=undefined;
                additional.current=false; setConfirmPickupOpen(false); apply(booked);
              })} style={({pressed})=>({minHeight:54,borderRadius:999,backgroundColor:'#0B3F36',alignItems:'center',justifyContent:'center',opacity:pressed||busy?0.78:1})}>
                <Text style={{color:'#FFFFFF',fontFamily:'PlusJakartaSans_700Bold',fontSize:16}}>{busy?screenText('uiRequesting'):screenText('uiConfirm')}</Text>
              </Pressable>
            </View>
          </SafeAreaView>
        </Modal>}

        {later && quote.schedule ? <SchedulePicker window={quote.schedule} disabled={expired||busy || stale}
          back={()=>{setLater(false);setError('');}}
          submit={pickupAt=>void action(async()=>{
            const result = await request<Reservation[]>('schedules',{quoteId:quote.id,pickupAt});
            setItems(result); setActivePkg(undefined); setQuote(undefined); setLater(false); setAreaId(undefined); setDraft(undefined);
          })}/> : (
          <Pressable
            accessibilityRole="button"
            disabled={expired || busy || stale || (guestName !== undefined && guestName.trim().length > 0 && guestName.trim().length < 2)}
            onPress={() => setConfirmPickupOpen(true)}
            style={({pressed})=>({
              minHeight: 52,
              borderRadius: 999,
              backgroundColor: expired || busy || stale ? '#F5E2B3' : '#FFB82E',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.88 : 1,
            })}
          >
            <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:15.5,color: expired || busy || stale ? '#8A7C58' : '#0B3F36'}}>
              {busy ? screenText('uiRequesting') : screenText('uiBookNow')}
            </Text>
          </Pressable>
        )}
      </View>
    </View> : chooseCategory ? <View style={styles.page}>
      <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('back')} disabled={busy} onPress={back} style={{width:40,height:40,borderRadius:20,backgroundColor:'#F3EFE4',alignItems:'center',justifyContent:'center'}}>
          <View style={{transform:[{rotate:'180deg'}]}}><Icon name="arrow" size={18} color="#0B3F36"/></View>
        </Pressable>
        <Text accessibilityRole="header" style={[styles.heading,{flex:1}]}>{t('vehicle')}</Text>
      </View>
      {offers[0]?.durationSeconds!=null&&<Text style={styles.muted}>{t('travelTime')} · {Math.ceil(offers[0].durationSeconds/60)} {t('minuteUnit')}</Text>}
      <Reveal duration={200}>{vehiclePicker}</Reveal>
      {!categories.some(c=>offers.some(q=>q.categoryCode===c.code))&&<Text style={styles.error}>{screenText('uiNoVehicleCategoriesAvailableTryAgainShortly')}</Text>}
    </View> : <View style={{flex:1,backgroundColor:'#FBF9F4'}}>
      {(scheduleNext||activePkg)&&<View style={{paddingHorizontal:14,paddingTop:8,gap:8,backgroundColor:'#FBF9F4'}}>
        {scheduleNext&&<Button secondary icon="clock" label={t('bookLater')+' ✓ · '+t('uiCancel')} onPress={()=>setScheduleNext(false)}/>}
        {activePkg&&<Tile icon="close" title={activePkg.name} subtitle={packageTerms(activePkg)+' · '+t('removePackage')} disabled={busy} onPress={()=>setActivePkg(undefined)}/>}
      </View>}
      {!areaPicker&&area?.center&&<PinMap key={area.id+':'+placeRevision} area={{...area,center:area.center}} disabled={busy || stale} initial={draft} onDraft={next=>{setDraft(next);setError('');}}
        categories={categories.filter(c=>!activePkg||c.code===activePkg.categoryCode).map(c=>({code:c.code,name:c.name,icon:categoryIcons[c.code]??'car'}))} selectedCategory={preferredCategory??categories[0]?.code} onCategory={setPreferredCategory}
        onOpenOngoing={()=>setOngoingModal(true)} ongoingCount={activeRides.length}
        onLaterPress={()=>{setScheduleNext(!scheduleNext);setError('');}}
        guestName={guestName} onGuestNameChange={setGuestName}
        mapType={mapType} onToggleMapType={()=>setMapType(m=>m==='standard'?'hybrid':'standard')}
        onBackPress={planning?back:undefined}
        quote={(pickup,dropoff,stops,labels)=>{const plan:RideDraft={pins:{pickup,dropoff},stops,labels,tripMode:stops.length&&pickup.latitude===dropoff.latitude&&pickup.longitude===dropoff.longitude?"return":"one_way"};setDraft(plan);compareFares(area.id,plan);}} />}

      {/* ONGOING TRIPS MODAL */}
      {ongoingModal&&<Modal transparent animationType="none" onRequestClose={()=>setOngoingModal(false)}>
        <SafeAreaView edges={['top','bottom']} style={{flex:1,backgroundColor:'#FBF9F4'}}>
          <View style={{flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:14,paddingVertical:14,backgroundColor:'#FFFFFF',borderBottomWidth:1,borderColor:'#E4DEC9'}}>
            <Pressable onPress={()=>setOngoingModal(false)} style={{width:38,height:38,borderRadius:19,alignItems:'center',justifyContent:'center'}}>
              <View style={{transform:[{rotate:'180deg'}]}}><Icon name="arrow" size={20} color="#0B3F36"/></View>
            </Pressable>
            <Text style={[styles.heading,{fontSize:18.5}]}>{screenText('uiOngoing')}</Text>
          </View>
          {activeRides.length>0 ? <ScrollView contentContainerStyle={{padding:16,gap:10}}>
            {activeRides.map(item=><Tile key={item.id} icon="car" title={item.guestName??t('myRide')} subtitle={locationLabel(item.dropoff,t('destinationPin'))+' · '+t(item.status)} disabled={busy} onPress={()=>{additional.current=false;apply(item);setOngoingModal(false);}}/>)}
          </ScrollView> : <View style={{flex:1,alignItems:'center',justifyContent:'center',padding:32,gap:16}}>
            <View style={{width:84,height:84,borderRadius:18,borderWidth:2.5,borderColor:'#D5CCB6',backgroundColor:'#FFFFFF',alignItems:'center',justifyContent:'center'}}>
              <Icon name="receipt" size={40} color="#7C948E"/>
            </View>
            <Text style={{fontSize:15,color:'#546E68',textAlign:'center',fontFamily:'PlusJakartaSans_500Medium'}}>{screenText('uiYouHaveNoOngoingTripsAtThe')}</Text>
          </View>}
        </SafeAreaView>
      </Modal>}

      {/* Below-the-fold warm ivory utility cards (packages, scheduled rides, service areas, safety) */}
      <View style={{paddingHorizontal:16,paddingVertical:14,gap:14,backgroundColor:'#FBF9F4'}}>
        {!activePkg&&mapAreas.length>0&&packages.length>0&&<View style={{gap:10}}>
          <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
            <Text style={styles.heading}>{t('packageList')}</Text>
            <Text style={[styles.muted,{fontSize:12}]}>{screenText('uiSriLanka')}</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:10}}>
            {packages.map(pkg=><Pressable key={pkg.id} accessibilityRole="button" onPress={()=>setSelectedPkg(pkg)}
              style={({pressed})=>({width:205,padding:13,borderRadius:14,backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#E4DEC9',gap:5,opacity:pressed?0.8:1})}>
              <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}>
                <View style={{paddingHorizontal:8,paddingVertical:2,borderRadius:99,backgroundColor:pkg.kind==='outstation'?'#E6F4EE':'#FFF4D6'}}>
                  <Text style={{fontSize:10,fontFamily:'PlusJakartaSans_700Bold',color:'#0B3F36',textTransform:'uppercase'}}>{t(pkg.kind)}</Text>
                </View>
                <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:'#546E68'}}>{pkg.hours} {t('packageHour')} · {pkg.includedKm} km</Text>
              </View>
              <Text numberOfLines={1} style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',fontSize:14}]}>{pkg.name}</Text>
              <Text style={{fontFamily:'Fraunces_700Bold',fontSize:16,color:'#0B3F36'}}>{fare(pkg.baseFareMinor)}</Text>
              <Text numberOfLines={2} style={[styles.muted,{fontSize:11.5}]}>{pkg.description}</Text>
            </Pressable>)}
          </ScrollView>
        </View>}
        {selectedPkg&&<Modal transparent animationType="none" onRequestClose={()=>setSelectedPkg(undefined)}>
          <View style={{flex:1,backgroundColor:'rgba(11,63,54,.48)',justifyContent:'flex-end'}}>
            <SafeAreaView edges={['bottom']} accessibilityViewIsModal style={{backgroundColor:'#FFFFFF',borderTopLeftRadius:24,borderTopRightRadius:24,padding:20,gap:12}}>
              <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8}}>
                <Text accessibilityRole="header" style={[styles.heading,{flex:1}]}>{selectedPkg.name}</Text>
                <Pressable accessibilityRole="button" onPress={()=>setSelectedPkg(undefined)} style={{width:36,height:36,borderRadius:18,backgroundColor:'#F3EFE4',alignItems:'center',justifyContent:'center'}}><Icon name="close" size={18} color="#0B3F36"/></Pressable>
              </View>
              <Text style={styles.title}>{fare(selectedPkg.baseFareMinor)}</Text>
              <Text style={styles.body}>{packageTerms(selectedPkg)}</Text>
              {!!selectedPkg.description&&<Text style={styles.muted}>{selectedPkg.description}</Text>}
              <Button icon="car" label={t('setPackageRoute')} disabled={busy||stale} onPress={()=>{
                setActivePkg(selectedPkg);setPreferredCategory(selectedPkg.categoryCode);setOffers([]);setSelectedPkg(undefined);
                if(!area) setAreaPicker(true);else setAreaId(area.id);
              }}/>
            </SafeAreaView>
          </View>
        </Modal>}
        {!areaId&&<Upcoming items={items} disabled={busy || stale} cancel={id=>void action(async()=>{
          setItems(await request<Reservation[]>('schedules/'+id+'/cancel',{}));
        })}/>}
        {!areaPicker&&!area&&mapAreas.length>0&&<Tile icon="search" title={t('whereTo')} subtitle={t('searchOrMap')} disabled={busy||stale} onPress={begin}/>}
        {areaPicker&&<><Text style={styles.heading}>{screenText('uiChooseYourServiceArea')}</Text>{mapAreas.map(item=><Tile key={item.id} icon="pin" title={item.pickup} subtitle={screenText('uiChooseAnySupportedPickupAndDestination')} disabled={busy||stale} onPress={()=>{setAreaId(item.id);setAreaPicker(false);}}/>)}</>}
        {!mapAreas.length&&<Text style={styles.muted}>{loaded?screenText('uiMapBookingIsCurrentlyUnavailable'):screenText('uiCheckingServiceCoverage')}</Text>}
        {!activePkg&&!areaPicker&&!areaId&&routes.filter(route=>!route.center).map(route=><Tile key={route.id} icon="route" title={route.pickup+' → '+route.dropoff} subtitle={screenText('uiFixedFareService')} disabled={busy||stale} onPress={()=>{compareFares(route.id);}}/>)}
        {!planning&&<Safety/>}
      </View>
    </View>}
  </ScrollView>;
}

function LocalRiderShell(){
  const [selection,setSelection]=useState<PlaceSelection>();
  const [rebook,setRebook]=useState<RebookDraft>();
  return <Shell role="rider" onChoosePlace={value=>{setSelection(value);return true;}} onRebook={draft=>{setRebook(draft);return true;}}>{visible => <Rider visible={visible} selection={selection} onSelectionHandled={()=>setSelection(undefined)} rebook={rebook} onRebookHandled={()=>setRebook(undefined)}/>}</Shell>;
}

export default function App() {
  const [loaded,error]=useFonts({Fraunces_700Bold,Fraunces_800ExtraBold,PlusJakartaSans_400Regular,PlusJakartaSans_500Medium,PlusJakartaSans_700Bold,JetBrainsMono_700Bold});
  if(!loaded&&!error)return null;
  return <LanguageProvider><ScreenRecovery><LocalRiderShell/></ScreenRecovery></LanguageProvider>; }
