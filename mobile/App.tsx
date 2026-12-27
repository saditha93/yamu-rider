import {localized as screenText} from './Language';
import {useFonts} from 'expo-font';
import {Fraunces_700Bold,Fraunces_800ExtraBold} from '@expo-google-fonts/fraunces';
import {PlusJakartaSans_400Regular,PlusJakartaSans_500Medium,PlusJakartaSans_700Bold} from '@expo-google-fonts/plus-jakarta-sans';
import {JetBrainsMono_700Bold} from '@expo-google-fonts/jetbrains-mono';
import {LanguageProvider,useLanguage} from './Language';
import {PickupWait} from './PickupWait';
import {useMotion,Icon,Reveal,locationLabel,type IconName,RouteSummary,Tile,StatusIllustration} from './Design';
import {palette} from './HeritageAssets';
import {Safety} from './Safety';
import {TripChat} from './TripChat';
import {TripSharing} from './TripSharing';
import { RouteEditor } from './RouteEditor';
import {TrafficEta} from './TrafficEta';
import { SchedulePicker, Upcoming, pickupTime, type Reservation, type Window } from './Schedules';
import { Rating } from './History';
import {GoogleMap,googleMapsEnabled,decodeRoute} from './GoogleMap';
import { PinMap, type Area, type RideDraft } from './PinMap';
import { useEffect, useCallback, useRef, useState } from 'react';
import { Alert, Animated,Easing,Image,useWindowDimensions,AppState, BackHandler, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fare, request, type Trip } from './client';
import {Shell,type PlaceSelection,type RebookDraft} from './Shell';
import {SavedCards,type SavedCard} from './SavedCards';
import {alertRiderUpdate,setupRiderAlertChannel} from './RideAlerts';
import {Button,CashReceipt,notifySync,styles,useForegroundRefresh} from './Ui';
import {VehicleArt} from './VehicleArt';

type Route = Area & { dropoff: string };
type Category={
  code:string;name:string;seats:number;multiplier:number;
  firstKmIncluded?:number;firstKmMinor?:number;extraKmMinor?:number;perMinMinor?:number;minFareMinor?:number;
  promoBadge?:string|null;imageUrl?:string|null;sortOrder?:number;
};
type AvailablePromo={code:string;percent:number;fixedMinor:number;expiresAt:string;firstRide:boolean;categoryCode:string|null};
const categoryIcons:Record<string,IconName>={tuk:'tuk',flex:'car',economy:'car',standard:'car',car:'car',van:'van',xl:'van'};
const categoryAccents:Record<string,string>={tuk:'#0F766E',flex:'#0284C7',economy:'#0284C7',standard:'#E8A838',car:'#E8A838',van:'#6D28D9',xl:'#6D28D9'};

type RidePackage={id:string;code:string;name:string;kind:'hourly'|'airport'|'outstation';categoryCode:string;hours:number;includedKm:number;extraKmMinor:number;baseFareMinor:number;description:string};
type Quote = Route & { ridePackage?: RidePackage; originalFareMinor?:number;discountMinor?:number;promotionCode?:string|null; categoryName?:string;categoryCode?:string;encodedPolyline?:string; stops?:{latitude:number;longitude:number}[]; schedule?: Window; fareMinor: number; expiresAt: string; meters?: number; distanceSource?:string; durationSeconds?:number; baseMinor?: number; perKmMinor?: number; firstKmIncluded?: number; firstKmMinor?: number; extraKmMinor?: number; pricingMode?: string };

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
    <Text style={styles.muted}>Driver position at {new Date(captured).toLocaleTimeString()}</Text>
    <Button icon="navigation" secondary label={screenText('uiViewDriverOnMap')} onPress={openMap} />
    {!!error && <Text style={styles.error}>{error}</Text>}
  </>;
}

function PickupCheck({ trip, stale }: { trip: Trip; stale: boolean }) {
  const {t}=useLanguage();
  const identity = trip.pickupIdentity;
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
  return <View style={{ backgroundColor: '#EDF6F0', borderRadius: 24, padding: 16, gap: 12, borderWidth: 1, borderColor: '#BCE0C9' }}>
    <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
      <View style={{position:'relative'}}>
        {photos.profilePhoto
          ? <Image source={{uri:'data:image/jpeg;base64,'+photos.profilePhoto}} style={{width:58,height:58,borderRadius:29,borderWidth:2.5,borderColor:palette['brand-accent']}} accessibilityLabel={screenText('uiDriverPortrait')}/>
          : <View style={{width:58,height:58,borderRadius:29,backgroundColor:palette['brand-primary'],alignItems:'center',justifyContent:'center',borderWidth:2,borderColor:palette['brand-accent']}}><Text style={[styles.heading,{color:'white'}]}>{identity.name.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase()}</Text></View>}
        <View style={{position:'absolute',bottom:-1,right:-1,width:20,height:20,borderRadius:10,backgroundColor:'#10B981',borderWidth:2,borderColor:'white',alignItems:'center',justifyContent:'center'}}>
          <Icon name="check" size={11} color="white"/>
        </View>
      </View>
      <View style={{flex:1,minWidth:0,gap:3}}>
        <View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:6}}>
          <Text numberOfLines={1} style={[styles.heading,{flexShrink:1}]}>{identity.name}</Text>
          {!!trip.categoryName&&<View style={{paddingHorizontal:8,paddingVertical:2,borderRadius:99,backgroundColor:palette['brand-accent-soft']}}>
            <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}}>{trip.categoryName}</Text>
          </View>}
        </View>
        <Text numberOfLines={1} style={[styles.body,{fontSize:13,color:palette['ink-secondary']}]}>{identity.colour} · {identity.vehicle}</Text>
      </View>
    </View>
    <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,paddingHorizontal:12,paddingVertical:9,borderRadius:12,backgroundColor:'white',borderWidth:1.5,borderColor:palette['brand-accent']}}>
      <View style={{gap:1}}>
        <Text style={{fontSize:10,fontFamily:'PlusJakartaSans_700Bold',color:palette['ink-secondary'],letterSpacing:0.7}}>{screenText('uiVehicleNumber')}</Text>
        <Text accessibilityLabel={'Registration plate '+identity.plate.split('').join(' ')} style={{fontFamily:'JetBrainsMono_700Bold',fontSize:19,color:palette['brand-primary'],letterSpacing:1}}>{identity.plate}</Text>
      </View>
      <View style={{alignItems:'flex-end',gap:1,flexShrink:1}}>
        <Text style={{fontSize:10,fontFamily:'PlusJakartaSans_700Bold',color:palette['ink-secondary'],letterSpacing:0.7}}>{screenText('uiVehicle')}</Text>
        <Text numberOfLines={1} style={{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:palette.ink}}>{identity.colour} {identity.vehicle}</Text>
      </View>
    </View>
    {photos.vehiclePhoto
      ? <Image source={{uri:'data:image/jpeg;base64,'+photos.vehiclePhoto}} style={{width:'100%',height:170,borderRadius:18,backgroundColor:palette['bg-surface-3']}} resizeMode="cover" accessibilityLabel={screenText('uiAssignedVehiclePhoto')}/>
      : <View style={{flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:12,paddingVertical:10,borderRadius:16,backgroundColor:'rgba(255,255,255,0.72)',borderWidth:1,borderColor:palette.border}}>
          <Icon name={categoryIcons[trip.categoryCode??'standard']??'car'} size={18} color={palette['brand-primary']}/>
          <Text style={[styles.muted,{fontSize:12,flex:1}]}>{identity.colour} {identity.vehicle} ({identity.plate})</Text>
        </View>}
    {trip.status !== 'in_progress' && <>
      <Text style={styles.muted}>{trip.guestName ? 'Ask your passenger to check the vehicle and plate before boarding. If they differ, keep the PIN private and cancel the ride.' : 'Check the vehicle and plate before boarding. If they differ, keep your PIN private and cancel the ride.'}</Text>
      {trip.status === 'arrived' && !!trip.pickupPin && !stale && (confirmed
        ? <><Text style={styles.body}>{trip.guestName ? screenText('uiGiveThisPinToYourGuestAfter') : screenText('uiTellYourDriverThisPickupPin')}</Text><View style={{flexDirection:'row',gap:7,justifyContent:'center'}}>{trip.pickupPin.split('').map((digit,index)=><View key={index} style={{width:42,height:46,borderRadius:10,backgroundColor:palette['brand-accent-soft'],alignItems:'center',justifyContent:'center'}}><Text style={[styles.pin,{fontSize:23,letterSpacing:0}]}>{digit}</Text></View>)}</View>
          <Button secondary label={t('hidePin')} onPress={() => setConfirmed(false)} /></>
        : <Button label={t('showPin')} onPress={() => setConfirmed(true)} />)}
    </>}
  </View>;
}

function TripMap({trip,stale,mapType='standard',onToggleMapType}:{trip:Trip;stale:boolean;mapType?:'standard'|'hybrid';onToggleMapType?:()=>void}){
  const captured=Date.parse(trip.driverLocation?.capturedAt??'');
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  const driver=!stale&&now-captured>=-5000&&now-captured<30000?trip.driverLocation:undefined;
  if(!trip.mapDetails?.pickup)return driver?<GoogleMap center={driver} driver={driver} categoryCode={trip.categoryCode} mapType={mapType} onToggleMapType={onToggleMapType} follow/>:null;
  const searching=trip.status==='requested'&&!stale;
  return <View style={{position:'relative',borderRadius:24,overflow:'hidden'}}>
    <GoogleMap center={trip.mapDetails.pickup} pickup={trip.mapDetails.pickup} dropoff={trip.mapDetails.dropoff}
      stops={trip.mapDetails.stops} route={decodeRoute(trip.mapDetails.encodedPolyline)} driver={driver} categoryCode={trip.categoryCode} searching={searching} height={searching?340:250} fitRoute mapType={mapType} onToggleMapType={onToggleMapType}/>
    {searching&&<View pointerEvents="none" style={{position:'absolute',top:14,left:14,right:14,alignItems:'center'}}>
      <View style={{flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:14,paddingVertical:7,borderRadius:99,backgroundColor:'#0284C7',shadowColor:'#000',shadowOpacity:0.2,shadowRadius:6,elevation:4}}>
        <Text style={{color:'white',fontFamily:'PlusJakartaSans_700Bold',fontSize:12}}>Pickup</Text>
      </View>
    </View>}
  </View>;
}

function TripSteps({status}:{status:Trip['status']}){
  const {t}=useLanguage();
  const steps=['assigned','arrived','in_progress','completed'] as const;
  const labels=['stepMatched','stepArrived','stepOnTrip','stepDropoff'] as const;
  const current=steps.findIndex(step=>step===status);
  return <View style={{flexDirection:'row',gap:5}}>
    {steps.map((step,index)=><View key={step} accessible accessibilityState={{selected:index===current}}
      style={{flex:1,minHeight:38,justifyContent:'center',alignItems:'center',backgroundColor:index===current?palette['brand-accent-soft']:index<current?'#E4F3EB':palette['bg-surface-2'],borderRadius:10,padding:4}}>
      <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary'],textAlign:'center'}}>{t(labels[index])}</Text>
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

function CancelRide({ disabled, cancel, cancellationMinor }: { disabled: boolean; cancel: (reason: string) => void; cancellationMinor:number }) {
  const {t}=useLanguage();
  const [open, setOpen] = useState(false);
  if (!open) return <Button icon="close" secondary disabled={disabled} label={t('cancelRide')} onPress={() => setOpen(true)} />;
  return <View style={{ gap: 9 }}>
    <Text style={styles.heading}>{t('cancelQuestion')}</Text>
    <Text style={styles.muted}>{screenText('uiChooseAReasonToCancelThisRide')}</Text>
    {cancellationMinor>0&&<Text style={styles.body}>Plans changed · {fare(cancellationMinor)} cancellation fee will be assessed.</Text>}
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
      style={({pressed})=>({width:124,alignItems:'center',gap:5,paddingHorizontal:10,paddingVertical:11,borderWidth:selected?2:1,borderRadius:20,
        borderColor:selected?palette['brand-primary']:'rgba(15,61,62,0.12)',backgroundColor:selected?'#FDFBF6':'white',
        shadowColor:palette['brand-primary'],shadowOffset:{width:0,height:selected?6:2},
        shadowRadius:selected?10:4,shadowOpacity:selected?.14:.05,elevation:selected?3:1,opacity:pressed?.8:1})}>
      <Text style={{fontSize:11.5,fontFamily:'PlusJakartaSans_700Bold',color:palette.ink}}>{etaMins} {etaMins===1?'min':'mins'}</Text>
      <VehicleArt code={category.code} imageUrl={category.imageUrl} width={66} height={44}/>
      <View style={{flexDirection:'row',alignItems:'center',gap:4}}>
        <Text numberOfLines={1} style={{fontSize:12.5,fontFamily:'PlusJakartaSans_700Bold',color:palette.ink}}>{category.name.replace(/^Yamu\s+/i,'')}</Text>
        <Text style={{fontSize:11,color:palette['ink-secondary']}}>👤{category.seats}</Text>
      </View>
      <View style={{flexDirection:'row',alignItems:'center',gap:3}}>
        <Text numberOfLines={1} style={{fontSize:12.5,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}}>{fare(option.fareMinor)}</Text>
        {onInfo&&<Pressable hitSlop={8} onPress={e=>{e.stopPropagation();onInfo();}} style={{width:16,height:16,borderRadius:8,borderWidth:1,borderColor:'#0284C7',alignItems:'center',justifyContent:'center'}}>
          <Text style={{fontSize:9.5,fontFamily:'PlusJakartaSans_700Bold',color:'#0284C7'}}>i</Text>
        </Pressable>}
      </View>
      <View style={{flexDirection:'row',alignItems:'center',gap:3,paddingTop:2}}>
        <Text style={{fontSize:11,color:'#E8A838'}}>★</Text>
        <Text style={{fontSize:10.5,fontFamily:'PlusJakartaSans_700Bold',color:palette['ink-secondary']}}>{stars} Stars</Text>
      </View>
    </Pressable>
  </Animated.View>;
}

function Rider({selection,onSelectionHandled,rebook,onRebookHandled}:{selection?:PlaceSelection;onSelectionHandled:()=>void;rebook?:RebookDraft;onRebookHandled:()=>void}) {
  const {t}=useLanguage();
  const [trip, setTrip] = useState<Trip>();
  const [activeRides,setActiveRides]=useState<Trip[]>([]);
  const [maxRides,setMaxRides]=useState(1);
  const additional=useRef(false);
  const ride = useRef<Trip | undefined>(undefined);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [later,setLater] = useState(false);
  const [mapType,setMapType] = useState<'standard'|'hybrid'>('standard');
  const [ongoingModal,setOngoingModal] = useState(false);
  const [confirmPickupOpen,setConfirmPickupOpen] = useState(false);
  const [driverNote,setDriverNote] = useState('');
  const [secondaryPhone,setSecondaryPhone] = useState('');
  const [quoteNearby,setQuoteNearby] = useState<{latitude:number;longitude:number;categoryCode:string;etaMinutes:number}[]>([]);
  const [bookingPanel,setBookingPanel]=useState<'fare'|'options'|'payment'|'note'|'promo'>();
  const [paymentMethod,setPaymentMethod]=useState<'cash'|'lankaqr'|'card'|'wallet'>('cash');
  const [paymentCfg,setPaymentCfg]=useState<{cardEnabled:boolean;lankaQrEnabled?:boolean;provider:'payhere'|'paypal'|'stripe';lkrPerUsd?:number}>({cardEnabled:false,lankaQrEnabled:false,provider:'payhere',lkrPerUsd:300});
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
  const [expired,setExpired]=useState(false);
  useEffect(()=>{
    if(!offers.length)return;
    const remaining=Math.min(...offers.map(q=>Date.parse(q.expiresAt)))-Date.now();
    const timeout=setTimeout(()=>setExpired(true),Math.max(0,remaining));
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

  function apply(value: Trip) {
    setActivePkg(undefined);
    if (ride.current?.id === value.id && ride.current.version > value.version) return;
    const prevStatus = ride.current?.id === value.id ? ride.current.status : undefined;
    ride.current = value;
    setTrip(value);
    setActiveRides(items=>[...items.filter(item=>item.id!==value.id),...(!['completed','cancelled'].includes(value.status)?[value]:[])]);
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
      const active=await request<{trip:Trip|null;trips?:Trip[];maxRides?:number}>('trips/active',undefined,signal);
      if(signal.aborted||pending.current||ride.current!==observed)return;
      setActiveRides(active.trips??(active.trip?[active.trip]:[]));
      setMaxRides(active.maxRides??1);
      if (observed) {
        const [available,vehicleCategories,paymentConfig,cardsData]=await Promise.all([
          request<Route[]>('routes',undefined,signal),
          request<Category[]>('categories',undefined,signal),
          request<{cardEnabled:boolean;lankaQrEnabled?:boolean;provider:'payhere'|'paypal'|'stripe';lkrPerUsd?:number}>('payments/config',undefined,signal).catch(()=>null),
          request<SavedCard[]>('cards',undefined,signal).catch(()=>null),
        ]);
        if(signal.aborted||pending.current||ride.current!==observed)return;
        setRoutes(available);setCategories(vehicleCategories);
        if(paymentConfig)setPaymentCfg(paymentConfig);
        if(cardsData)setSavedCards(cardsData);
        if (!['completed', 'cancelled'].includes(observed.status)) {
          const latest = await request<Trip>('trips/' + observed.id, undefined, signal);
          if (!signal.aborted && ride.current === observed && !pending.current) apply(latest);
        }
      } else {
        const started = revision.current;
        const [available, reservations, vehicleCategories, paymentConfig, walletData, pubCfg, cardsData, pkgsData, promosData] = await Promise.all([
          request<Route[]>('routes', undefined, signal),
          request<Reservation[]>('schedules', undefined, signal).catch(()=>null),
          request<Category[]>('categories',undefined,signal).catch(()=>null),
          request<{cardEnabled:boolean;lankaQrEnabled?:boolean;provider:'payhere'|'paypal'|'stripe';lkrPerUsd?:number}>('payments/config',undefined,signal).catch(()=>null),
          request<{balanceMinor:number}>('wallet',undefined,signal).catch(()=>null),
          request<{announcementBanner?:string}>('config/public',undefined,signal).catch(()=>null),
          request<SavedCard[]>('cards',undefined,signal).catch(()=>null),
          request<RidePackage[]>('packages',undefined,signal).catch(()=>null),
          request<AvailablePromo[]>('promotions/available',undefined,signal).catch(()=>null),
        ]);
        if (!signal.aborted && !ride.current && !pending.current) {
          if (active.trip&&!additional.current) apply(active.trip);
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
    } catch { if (!signal.aborted) setStale(true); }
  }, []);
  useForegroundRefresh(refresh, 'dispatch');

  async function action(work: () => Promise<void>) {
    if (pending.current) return;
    revision.current++; setError(''); pending.current = true; setBusy(true);
    try { await work(); notifySync('dispatch'); }
    catch (failure) { setError(failure instanceof Error ? failure.message : screenText('uiCouldNotUpdateYourRide')); }
    finally { pending.current = false; setBusy(false); }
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
    if(trip||(!areaId&&!quote&&!areaPicker&&!chooseCategory))return;
    const subscription=BackHandler.addEventListener('hardwareBackPress',()=>{back();return true;});
    return()=>subscription.remove();
  },[trip,activePkg,areaId,quote,later,areaPicker,busy,chooseCategory]);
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
        routeId,compare:true,...(plan?{packageId:activePkg?.id,...plan.pins,stops:plan.stops,...plan.labels}:{}),
      });
      setOffers(prices);setExpired(false);setPromo('');
      const best=prices.find(q=>q.categoryCode===preferredCategory)??prices[0];
      if(best){
        if(activePkg&&plan){
          if(!best.ridePackage||best.ridePackage.id!==activePkg.id)throw Error(t('packageUnavailable'));
          setActivePkg({...activePkg,...best.ridePackage});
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
  return <>
    {planning?<View style={{flexDirection:'row',alignItems:'center',gap:12}}><Pressable accessibilityRole="button" accessibilityLabel={t('back')} disabled={busy} onPress={back} style={{width:48,height:48,borderRadius:15,backgroundColor:'white',alignItems:'center',justifyContent:'center',shadowColor:palette['brand-primary'],shadowOffset:{width:0,height:2},shadowRadius:6,shadowOpacity:0.1,elevation:2}}><View style={{transform:[{rotate:'180deg'}]}}><Icon name="arrow" size={24}/></View></Pressable><Text accessibilityRole="header" style={[styles.title,{flex:1,fontSize:22}]}>{later?t('schedule'):quote?t('confirm'):chooseCategory?t('vehicle'):t('plan')}</Text></View>:trip?<Reveal key={trip.status}><Text accessibilityRole="header" style={styles.title}>{t(trip.status)}</Text></Reveal>:(!area?.center&&<Reveal key="home"><Text accessibilityRole="header" style={styles.title}>{t('whereTo')}</Text></Reveal>)}

    {!!announcementBanner&&<View style={{padding:12,borderRadius:14,backgroundColor:palette['brand-accent-soft'],borderWidth:1,borderColor:palette['brand-accent']}}>
      <Text style={[styles.body,{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>{announcementBanner}</Text>
    </View>}
    {expired&&(quote||chooseCategory)&&<Text accessibilityRole="alert" style={styles.error}>{t('fareExpired')}</Text>}
    {stale && <View accessibilityRole="alert" style={{flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:12,paddingVertical:9,borderRadius:14,backgroundColor:'#FFF4DB',borderWidth:1,borderColor:'#F3C669'}}><View style={{width:8,height:8,borderRadius:4,backgroundColor:'#D97706'}}/><Text style={[styles.body,{flex:1,fontSize:13,color:'#7C4A03'}]}>{t('stale')}</Text></View>}
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    {!planning&&(activeRides.length>1||activeRides.length>0&&maxRides>1)&&<View style={styles.card}>
      <Text style={styles.heading}>{t('activeRides')} · {activeRides.length}</Text>
      {activeRides.map(item=><Tile key={item.id} icon="car" title={item.guestName??t('myRide')} subtitle={locationLabel(item.dropoff,t('destinationPin'))+' · '+t(item.status)} disabled={busy} onPress={()=>{additional.current=false;apply(item);}}/>)}
      {trip&&activeRides.length<maxRides&&routes.length>0&&<Button secondary label={t('anotherPassenger')} disabled={busy||stale} onPress={()=>{additional.current=true;ride.current=undefined;setTrip(undefined);setQuote(undefined);setAreaId(undefined);setDraft(undefined);setChooseCategory(false);setLater(false);begin();}}/>}
    </View>}
    {trip ? <>
      {['requested','assigned','arrived','in_progress'].includes(trip.status)&&<TripMap trip={trip} stale={stale} mapType={mapType} onToggleMapType={()=>setMapType(m=>m==='standard'?'hybrid':'standard')}/>}
      <View key={trip.id} style={[styles.card,{borderTopLeftRadius:28,borderTopRightRadius:28}]}>
      <View accessible={false} style={{width:40,height:5,borderRadius:99,backgroundColor:palette['border-strong'],alignSelf:'center'}}/>
      {['assigned','arrived','in_progress'].includes(trip.status)&&<>
        <TripSteps status={trip.status}/>
        <PickupCheck key={trip.id+':'+trip.status+':'+stale} trip={trip} stale={stale}/>
        <View style={{flexDirection:'row',gap:8,alignItems:'center'}}>
          <View style={{flex:1}}><TripChat key={'chat:'+trip.id} id={trip.id}/></View>
          <View style={{flex:1}}><Safety tripId={trip.id}/></View>
        </View>
        <Button secondary icon="phone" label={screenText('uiCallDriverPrivacyMasked')} disabled={busy||stale} onPress={()=>void action(async()=>{
          const res=await request<{dialNumber:string;note:string}>('trips/'+trip.id+'/call',{});
          Alert.alert('Privacy-masked call',`${res.note}\n\nDial ${res.dialNumber}?`,[
            {text:'Cancel',style:'cancel'},
            {text:'Call',onPress:()=>void Linking.openURL('tel:'+res.dialNumber.replace(/[^+\d]/g,'')).catch(()=>{})},
          ]);
        })}/>
      </>}
      {trip.pickupAt && <Text style={styles.body}>Scheduled · {pickupTime(trip.pickupAt)}</Text>}
      {(trip.status==='assigned'||trip.status==='in_progress') && <TrafficEta key={trip.id+trip.status+trip.version} id={trip.id} phase={trip.status}/>}
      <RouteSummary pickup={trip.pickup} dropoff={trip.dropoff}/>
      {!!trip.categoryName&&<Text style={styles.heading}>{trip.categoryName}</Text>}
      <PickupWait trip={trip} disabled={busy||stale}/>
      {!!trip.discountMinor&&<Text style={styles.body}>{t('originalFare')} {fare(trip.originalFareMinor??trip.fareMinor)} · {t('discount')} {fare(trip.discountMinor)}</Text>}
      {!!trip.waitingMinor&&<Text style={styles.body}>{t('waitIncluded')} · {fare(trip.waitingMinor)}</Text>}
      {!!trip.cancellationMinor&&<Text style={styles.body}>{t('cancellationFee')} · {fare(trip.cancellationMinor)} · {t('uncollected')}</Text>}

      {trip.guestName && <Text style={styles.body}>Ride for {trip.guestName}</Text>}
      {trip.mapDetails?.stops?.map((p,i)=><Text key={i} style={styles.muted}>Stop {i+1} · Map pin{i<(trip.completedStops??0)?' · Completed':''}</Text>)}
      {trip.mapDetails && ['assigned','arrived','in_progress'].includes(trip.status) && <RouteEditor key={"route-editor:"+trip.id} trip={trip} disabled={busy||stale} applied={apply}/>}
      {['assigned','arrived','in_progress'].includes(trip.status) && <TripSharing key={'share:'+trip.id} id={trip.id}/>}
      {trip.paymentMethod==='card'&&trip.status!=='cancelled'&&<View style={{padding:13,borderRadius:15,backgroundColor:trip.paymentStatus==='paid'?'#E4F3EB':palette['bg-surface-2'],borderWidth:1,borderColor:trip.paymentStatus==='paid'?'#6EE7B7':palette.border,gap:8}}>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>{screenText('uiCardPayment')}</Text>
          <View style={{paddingHorizontal:9,paddingVertical:3,borderRadius:99,backgroundColor:trip.paymentStatus==='paid'?'#D1FAE5':trip.paymentStatus==='refunded'?'#E0E7FF':palette['brand-accent-soft']}}>
            <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:trip.paymentStatus==='paid'?'#047857':trip.paymentStatus==='refunded'?'#3730A3':'#92400E'}}>{trip.paymentStatus==='paid'?'Paid':trip.paymentStatus==='refunded'?screenText('uiRefunded'):screenText('uiPaymentDue')}</Text>
          </View>
        </View>
        {trip.paymentStatus!=='paid'&&trip.paymentStatus!=='refunded'&&<Button icon="wallet" label={`Pay ${fare(trip.fareMinor+(trip.tipMinor??0))} by Card`} disabled={busy||stale} onPress={()=>void action(async()=>{
          const session=await request<{checkoutUrl:string}>('payments/trips/'+trip.id+'/checkout',{});
          await Linking.openURL(session.checkoutUrl);
        })}/>}
      </View>}
      {trip.paymentMethod==='lankaqr'&&trip.status!=='cancelled'&&<View style={{padding:13,borderRadius:15,backgroundColor:trip.paymentStatus==='paid'?'#E4F3EB':palette['bg-surface-2'],borderWidth:1,borderColor:trip.paymentStatus==='paid'?'#6EE7B7':palette.border,gap:8}}>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>{screenText('uiLankaqrPayment')}</Text>
          <View style={{paddingHorizontal:9,paddingVertical:3,borderRadius:99,backgroundColor:trip.paymentStatus==='paid'?'#D1FAE5':palette['brand-accent-soft']}}>
            <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:trip.paymentStatus==='paid'?'#047857':'#92400E'}}>{trip.paymentStatus==='paid'?'Paid':screenText('uiScanToPay')}</Text>
          </View>
        </View>
        {trip.paymentStatus!=='paid'&&<>
          {lankaQr?.tripId===trip.id ? <View style={{alignItems:'center',gap:6,paddingVertical:6}}>
            <Image source={{uri:'data:image/png;base64,'+lankaQr.qrImageBase64}} style={{width:210,height:210,borderRadius:12,backgroundColor:'white'}} resizeMode="contain"/>
            <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>{fare(lankaQr.amountMinor)}</Text>
            <Text style={[styles.muted,{fontSize:11}]}>Scan with any Sri Lankan bank app · Ref {lankaQr.reference}</Text>
          </View> : <Button icon="qr" label={`Show LankaQR · ${fare(trip.fareMinor+(trip.tipMinor??0))}`} disabled={busy||stale} onPress={()=>void action(async()=>{
            const qr=await request<{reference:string;amountMinor:number;qrImageBase64:string}>('payments/trips/'+trip.id+'/lankaqr',{});
            setLankaQr({tripId:trip.id,reference:qr.reference,amountMinor:qr.amountMinor,qrImageBase64:qr.qrImageBase64});
          })}/>}
        </>}
      </View>}
      {trip.paymentMethod==='wallet'&&trip.status!=='cancelled'&&<View style={{padding:13,borderRadius:15,backgroundColor:'#E4F3EB',borderWidth:1,borderColor:'#6EE7B7',flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
        <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>Yamu Wallet</Text>
        <View style={{paddingHorizontal:9,paddingVertical:3,borderRadius:99,backgroundColor:'#D1FAE5'}}>
          <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:'#047857'}}>{screenText('uiPaid')}</Text>
        </View>
      </View>}
      {trip.status === 'completed' ? <Reveal pop duration={280}><View style={{borderRadius:20,backgroundColor:palette['bg-surface-2'],borderWidth:1.5,borderColor:'#A7F3D0',overflow:'hidden',gap:0}}>
        <View style={{backgroundColor:palette['brand-primary'],padding:16,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12}}>
          <View style={{flexDirection:'row',alignItems:'center',gap:10,flex:1}}>
            <View style={{width:42,height:42,borderRadius:21,backgroundColor:'#10B981',alignItems:'center',justifyContent:'center',borderWidth:2,borderColor:'rgba(255,255,255,0.4)'}}>
              <Icon name="check" size={22} color="white"/>
            </View>
            <View style={{flex:1}}>
              <Text style={{fontFamily:'Fraunces_700Bold',fontSize:18,color:'white'}}>{screenText('uiYouVeArrived')}</Text>
              <Text style={{fontFamily:'PlusJakartaSans_500Medium',fontSize:12,color:'rgba(255,255,255,0.82)'}}>{trip.paymentMethod==='card'?'Card':trip.paymentMethod==='lankaqr'?'LankaQR':trip.paymentMethod==='wallet'?'Yamu Wallet':t('cash')} · Completed</Text>
            </View>
          </View>
          <View style={{alignItems:'flex-end'}}>
            <Text style={{fontFamily:'Fraunces_800ExtraBold',fontSize:18,color:palette['brand-accent']}}>{fare(trip.fareMinor+(trip.tipMinor??0))}</Text>
            {!!trip.tipMinor&&<Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:11,color:'#A7F3D0'}}>incl. {fare(trip.tipMinor)} tip</Text>}
          </View>
        </View>
        {trip.pickupIdentity&&<View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,paddingHorizontal:14,paddingVertical:11,backgroundColor:palette['bg-surface'],borderBottomWidth:1,borderColor:palette.border}}>
          <View style={{flexDirection:'row',alignItems:'center',gap:9,flex:1}}>
            <View style={{width:36,height:36,borderRadius:18,backgroundColor:palette['brand-primary-soft'],alignItems:'center',justifyContent:'center'}}>
              <Text style={{fontFamily:'Fraunces_700Bold',fontSize:15,color:palette['brand-primary']}}>{trip.pickupIdentity.name.slice(0,1).toUpperCase()}</Text>
            </View>
            <View style={{flex:1}}>
              <Text numberOfLines={1} style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',fontSize:14}]}>{trip.pickupIdentity.name}</Text>
              <Text numberOfLines={1} style={[styles.muted,{fontSize:12}]}>{trip.pickupIdentity.colour} {trip.pickupIdentity.vehicle}</Text>
            </View>
          </View>
          <View style={{paddingHorizontal:9,paddingVertical:4,borderRadius:8,backgroundColor:palette['brand-accent-soft'],borderWidth:1,borderColor:palette['brand-accent']}}>
            <Text style={{fontFamily:'JetBrainsMono_700Bold',fontSize:12,color:palette['brand-primary']}}>{trip.pickupIdentity.plate}</Text>
          </View>
        </View>}
        <View style={{padding:14,gap:12}}>
          <CashReceipt trip={trip} />
          <Rating key={trip.id} id={trip.id} initialTip={trip.tipMinor??0} />
        </View>
      </View></Reveal> :
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:8}}>
          <Text style={styles.body}>{fare(trip.fareMinor)} · {trip.paymentMethod==='card'?'Card':trip.paymentMethod==='lankaqr'?'LankaQR':trip.paymentMethod==='wallet'?'Yamu Wallet':t('cash')}</Text>
          {['requested','assigned','arrived','in_progress'].includes(trip.status)&&trip.paymentStatus!=='paid'&&trip.paymentMethod!=='wallet'&&<Pressable accessibilityRole="button" disabled={busy||stale} onPress={()=>setInRidePayModal(true)}
            style={({pressed})=>({flexDirection:'row',alignItems:'center',gap:5,paddingHorizontal:10,paddingVertical:5,borderRadius:99,backgroundColor:'#E4F3EB',borderWidth:1,borderColor:'#A7F3D0',opacity:pressed||busy?0.7:1})}>
            <Icon name="wallet" size={13} color="#047857"/>
            <Text style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:'#047857'}}>{screenText('uiChangePayment')}</Text>
          </Pressable>}
        </View>}
      {inRidePayModal&&['requested','assigned','arrived','in_progress'].includes(trip.status)&&trip.paymentStatus!=='paid'&&<Modal transparent animationType="none" onRequestClose={()=>{if(!busy)setInRidePayModal(false);}}>
        <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={{flex:1,backgroundColor:'rgba(11,63,54,.48)',justifyContent:'flex-end'}}>
          <Reveal duration={240}><SafeAreaView edges={['bottom']} accessibilityViewIsModal style={{maxHeight:'92%',backgroundColor:palette['bg-surface'],borderTopLeftRadius:28,borderTopRightRadius:28,padding:16}}>
            <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
              <Text accessibilityRole="header" style={styles.heading}>{screenText('uiSwitchPaymentMethod')}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t('closeBookingPanel')} disabled={busy} onPress={()=>setInRidePayModal(false)}
                style={{width:44,height:44,alignItems:'center',justifyContent:'center'}}><Icon name="close"/></Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:10,paddingBottom:12}}>
              {([
                {id:'cash',title:'Cash',subtitle:'Pay driver directly at dropoff',icon:'cash',enabled:true,badge:'Active'},
                {id:'card',title:savedCards[0]?`Card · ${savedCards[0].brand} •••• ${savedCards[0].last4}`:'Card',subtitle:savedCards[0]?`Default saved card (${savedCards[0].holderName})`:'Add a Visa or Mastercard below to switch to Card',icon:'wallet',enabled:paymentCfg.cardEnabled&&savedCards.length>0,badge:savedCards.length>0&&paymentCfg.cardEnabled?'Active':!paymentCfg.cardEnabled?'Unavailable':screenText('uiAddCard')},
                {id:'lankaqr',title:'LankaQR',subtitle:paymentCfg.lankaQrEnabled?'Scan & pay with any Sri Lankan bank app':'Activating once merchant keys are added',icon:'qr',enabled:!!paymentCfg.lankaQrEnabled,badge:paymentCfg.lankaQrEnabled?'Active':'Keys pending'},
              ] as const).map(method=>{
                const selected=(trip.paymentMethod??'cash')===method.id;
                return <Pressable key={method.id} accessibilityRole="button" disabled={!method.enabled||busy}
                  onPress={()=>void action(async()=>{
                    const updated=await request<Trip>('trips/'+trip.id+'/payment-method',{paymentMethod:method.id});
                    if(method.id!=='lankaqr')setLankaQr(undefined);
                    apply(updated);
                    setInRidePayModal(false);
                  })}
                  style={{flexDirection:'row',alignItems:'center',gap:12,padding:13,borderRadius:16,borderWidth:2,
                    borderColor:selected?palette['brand-primary']:palette.border,
                    backgroundColor:selected?'#E4F3EB':method.enabled?palette['bg-surface']:palette['bg-surface-2'],
                    opacity:method.enabled?1:0.7}}>
                  <View style={{width:40,height:40,borderRadius:12,backgroundColor:selected?palette['brand-primary']:palette['bg-surface-3'],alignItems:'center',justifyContent:'center'}}>
                    <Icon name={method.icon as IconName} size={20} color={selected?'white':palette['brand-primary']}/>
                  </View>
                  <View style={{flex:1,minWidth:0,gap:2}}>
                    <View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:6}}>
                      <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',flexShrink:1}]}>{method.title}</Text>
                      <View style={{paddingHorizontal:7,paddingVertical:2,borderRadius:99,backgroundColor:method.enabled?'#D1FAE5':palette['brand-accent-soft']}}>
                        <Text style={{fontSize:10,fontFamily:'PlusJakartaSans_700Bold',color:method.enabled?'#047857':'#92400E'}}>{method.badge}</Text>
                      </View>
                    </View>
                    <Text style={[styles.muted,{fontSize:12}]}>{method.subtitle}</Text>
                  </View>
                  {selected&&<Icon name="check" size={20} color={palette['brand-primary']}/>}
                </Pressable>;
              })}
              <View style={{marginTop:4,gap:8}}>
                <Text style={[styles.body,{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>{screenText('uiSavedCards')}</Text>
                <SavedCards cards={savedCards} onChange={setSavedCards} mode="rider" onCardAdded={()=>{
                  if(paymentCfg.cardEnabled){
                    void action(async()=>{
                      const updated=await request<Trip>('trips/'+trip.id+'/payment-method',{paymentMethod:'card'});
                      setLankaQr(undefined);
                      apply(updated);
                      setInRidePayModal(false);
                    });
                  }
                }}/>
              </View>
              {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
            </ScrollView>
          </SafeAreaView></Reveal>
        </KeyboardAvoidingView>
      </Modal>}
      {!stale && ['assigned','arrived','in_progress'].includes(trip.status) && (trip.driverLocation
        ? <DriverPosition key={"driver-position:"+trip.id} point={trip.driverLocation} />
        : <Text style={styles.muted}>{screenText('uiDriverLocationUnavailableTripUpdatesWillStill')}</Text>)}
      {trip.status === 'requested' && <View style={{gap:10}}>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <Text style={[styles.heading,{fontSize:18,flex:1}]}>Searching nearby drivers….</Text>
          {activeRides.length<maxRides&&<Pressable onPress={()=>{additional.current=true;ride.current=undefined;setTrip(undefined);setQuote(undefined);setAreaId(undefined);setDraft(undefined);begin();}}
            style={{paddingHorizontal:12,paddingVertical:6,borderRadius:999,backgroundColor:palette['brand-primary']}}>
            <Text style={{color:'white',fontFamily:'PlusJakartaSans_700Bold',fontSize:11.5}}>Book another ride</Text>
          </Pressable>}
        </View>
        <View style={{flexDirection:'row',gap:6}}>
          {[0,1,2,3].map(seg=><View key={seg} style={{flex:1,height:5,borderRadius:99,backgroundColor:seg===0?palette['brand-primary']:palette['bg-surface-3']}}/>)}
        </View>
        <SearchTimer trip={trip}/>
      </View>}
      {trip.status === 'cancelled' && !!trip.cancellationReason && <Text style={styles.body}>{trip.cancellationReason === screenText('uiNoDriverAvailable')
        ? screenText('uiNoDriverAcceptedInTimeYouCan') : 'Reason · ' + trip.cancellationReason}</Text>}
      {['requested','assigned','arrived'].includes(trip.status) && <CancelRide key={trip.id + trip.status}
        cancellationMinor={trip.status==='arrived'?trip.pickupPolicy?.cancel_minor??0:0} disabled={busy || stale} cancel={reason => void action(async () => apply(await request<Trip>('trips/' + trip.id + '/cancel', { reason })))} />}
      {['completed','cancelled'].includes(trip.status) && <Button icon="car" label={t('anotherRide')} onPress={() => { additional.current=false; ride.current = undefined; setLater(false); setTrip(undefined); setQuote(undefined); setAreaId(undefined); setDraft(undefined); }} />}
    </View></> : quote ? <>
      {!later&&quote.encodedPolyline&&area?.center&&draft?.pins.pickup&&draft.pins.dropoff&&<View style={{position:'relative',borderRadius:24,overflow:'hidden'}}>
        <GoogleMap center={area.center} pickup={draft.pins.pickup} dropoff={draft.pins.dropoff} stops={draft.stops}
          route={decodeRoute(quote.encodedPolyline)} nearbyDrivers={quoteNearby} categoryCode={quote.categoryCode} fitRoute height={275}
          mapType={mapType} onToggleMapType={()=>setMapType(m=>m==='standard'?'hybrid':'standard')}/>
        <View pointerEvents="none" style={{position:'absolute',top:12,left:12,right:12,flexDirection:'row',justifyContent:'space-between',gap:8}}>
          <View style={{flexDirection:'row',alignItems:'center',gap:6,paddingHorizontal:10,paddingVertical:6,borderRadius:999,backgroundColor:'rgba(255,255,255,0.96)',maxWidth:'48%',shadowColor:'#000',shadowOpacity:0.12,shadowRadius:6,elevation:3}}>
            <View style={{paddingHorizontal:7,paddingVertical:2,borderRadius:99,backgroundColor:'#0284C7'}}><Text style={{color:'white',fontSize:10,fontFamily:'PlusJakartaSans_700Bold'}}>Pickup</Text></View>
            <Text numberOfLines={1} style={{fontSize:11.5,fontFamily:'PlusJakartaSans_700Bold',color:palette.ink,flexShrink:1}}>{locationLabel(quote.pickup,'Your location')}</Text>
          </View>
          <View style={{flexDirection:'row',alignItems:'center',gap:6,paddingHorizontal:10,paddingVertical:6,borderRadius:999,backgroundColor:'rgba(255,255,255,0.96)',maxWidth:'48%',shadowColor:'#000',shadowOpacity:0.12,shadowRadius:6,elevation:3}}>
            <View style={{paddingHorizontal:7,paddingVertical:2,borderRadius:99,backgroundColor:'#D97706'}}><Text style={{color:'white',fontSize:10,fontFamily:'PlusJakartaSans_700Bold'}}>Drop</Text></View>
            <Text numberOfLines={1} style={{fontSize:11.5,fontFamily:'PlusJakartaSans_700Bold',color:palette.ink,flexShrink:1}}>{locationLabel(quote.dropoff,'Destination')}</Text>
          </View>
        </View>
      </View>}
      <View style={[styles.card,{borderTopLeftRadius:28,borderTopRightRadius:28,marginTop:!later&&quote.encodedPolyline?-22:0,paddingTop:14}]}>
      <View accessible={false} style={{width:40,height:4.5,borderRadius:99,backgroundColor:palette['border-strong'],alignSelf:'center'}}/>
      {activePkg?<View><Text style={styles.heading}>{activePkg.name}</Text><Text style={styles.muted}>{packageTerms(activePkg)}</Text></View>:!later&&vehiclePicker}
      {/* Clean 3-Cell Horizontal Utility Bar: Payment | Add Note | Add Promo */}
      {!later&&<View style={{flexDirection:'row',borderRadius:16,borderWidth:1,borderColor:palette.border,backgroundColor:'#FCFBF8',overflow:'hidden'}}>
        <Pressable accessibilityRole="button" onPress={()=>setBookingPanel('payment')} style={{flex:1.15,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:6,paddingVertical:12,paddingHorizontal:8,borderRightWidth:1,borderColor:palette.border}}>
          <Icon name={paymentMethod==='lankaqr'?'qr':paymentMethod==='card'||paymentMethod==='wallet'?'wallet':'cash'} size={17} color={palette['brand-primary']}/>
          <View style={{flexShrink:1}}>
            <Text numberOfLines={1} style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:palette.ink}}>{paymentMethod==='card'?(savedCards[0]?`•••• ${savedCards[0].last4}`:'Card'):paymentMethod==='lankaqr'?'LankaQR':paymentMethod==='wallet'?'Wallet':t('cash')}</Text>
            {paymentMethod==='card'&&savedCards[0]&&<Text numberOfLines={1} style={{fontSize:10,color:palette['ink-secondary']}}>{savedCards[0].holderName}</Text>}
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={()=>setBookingPanel('note')} style={{flex:0.9,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:5,paddingVertical:12,paddingHorizontal:8,borderRightWidth:1,borderColor:palette.border}}>
          <Icon name="message" size={16} color={driverNote?palette['brand-primary']:palette.ink}/>
          <Text numberOfLines={1} style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:driverNote?palette['brand-primary']:palette.ink}}>{driverNote?'Note ✓':'Add'}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={()=>setBookingPanel('promo')} style={{flex:1.15,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:5,paddingVertical:12,paddingHorizontal:8}}>
          <Icon name="zap" size={15} color="#0284C7"/>
          <Text numberOfLines={1} style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:quote.promotionCode?'#047857':'#0284C7'}}>{quote.promotionCode?`${quote.promotionCode} ✓`:'Add Promo'}</Text>
        </Pressable>
      </View>}
      {!!quote.discountMinor&&!later&&<Text style={[styles.muted,{fontSize:12,color:'#047857',fontFamily:'PlusJakartaSans_700Bold',textAlign:'center'}]}>{t('discount')} {fare(quote.discountMinor)} applied ({quote.promotionCode})</Text>}
      {bookingPanel&&<Modal transparent animationType="none" onRequestClose={()=>{if(!busy)setBookingPanel(undefined);}}>
        <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={{flex:1,backgroundColor:'rgba(11,63,54,.48)',justifyContent:'flex-end'}}>
          <Reveal duration={240}><SafeAreaView edges={['bottom']} accessibilityViewIsModal style={{maxHeight:'92%',backgroundColor:palette['bg-surface'],borderTopLeftRadius:28,borderTopRightRadius:28,padding:18}}>
            <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,marginBottom:8}}>
              <Text accessibilityRole="header" style={styles.heading}>
                {bookingPanel==='payment'?'Payments':bookingPanel==='note'?'Add note for driver':bookingPanel==='promo'?'Promotions':bookingPanel==='fare'?t('fareDetails'):t('bookingOptions')}
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t('closeBookingPanel')} disabled={busy}
                onPress={()=>setBookingPanel(undefined)}
                style={{width:40,height:40,borderRadius:20,alignItems:'center',justifyContent:'center',backgroundColor:palette['bg-surface-2']}}><Icon name="close" size={18}/></Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:11,paddingBottom:12}}>
              {bookingPanel==='payment'?<>
                <Text style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:palette['ink-secondary'],letterSpacing:0.5}}>PERSONAL</Text>
                {([
                  {id:'cash',title:'Cash',subtitle:'Pay driver directly at dropoff',icon:'cash',enabled:true,badge:'Active'},
                  {id:'card',title:savedCards[0]?`${savedCards[0].brand} •••• ${savedCards[0].last4}`:'Card',subtitle:savedCards[0]?savedCards[0].holderName:'Add a Visa or Mastercard below to enable Card',icon:'wallet',enabled:paymentCfg.cardEnabled&&savedCards.length>0,badge:savedCards.length>0&&paymentCfg.cardEnabled?'Active':!paymentCfg.cardEnabled?'Unavailable':screenText('uiAddCard')},
                  {id:'wallet',title:`Yamu Cash ${fare(walletBalanceMinor)}`,subtitle:walletBalanceMinor>=(quote?.fareMinor??0)&&walletBalanceMinor>0?'Instant wallet pay':`Need ${fare(quote?.fareMinor??0)}`,icon:'wallet',enabled:walletBalanceMinor>0&&walletBalanceMinor>=(quote?.fareMinor??0),badge:walletBalanceMinor>0&&walletBalanceMinor>=(quote?.fareMinor??0)?'New':screenText('uiLowBalance')},
                  {id:'lankaqr',title:'Pay with LankaQR',subtitle:paymentCfg.lankaQrEnabled?'Scan with any Sri Lankan bank app':'Activating once merchant keys are added',icon:'qr',enabled:!!paymentCfg.lankaQrEnabled,badge:paymentCfg.lankaQrEnabled?'Active':'Keys pending'},
                ] as const).map(method=>{
                  const selected=paymentMethod===method.id;
                  return <Pressable key={method.id} accessibilityRole="button" disabled={!method.enabled}
                    onPress={()=>{setPaymentMethod(method.id);setBookingPanel(undefined);}}
                    style={{flexDirection:'row',alignItems:'center',gap:12,padding:13,borderRadius:18,borderWidth:1.5,
                      borderColor:selected?palette['brand-primary']:palette.border,
                      backgroundColor:selected?'#EDF6F0':method.enabled?'white':palette['bg-surface-2'],
                      opacity:method.enabled?1:0.65}}>
                    <View style={{width:20,height:20,borderRadius:10,borderWidth:2,borderColor:selected?palette['brand-primary']:'#A8B3B0',backgroundColor:selected?palette['brand-primary']:'transparent',alignItems:'center',justifyContent:'center'}}>
                      {selected&&<Icon name="check" size={11} color="white"/>}
                    </View>
                    <View style={{width:36,height:36,borderRadius:12,backgroundColor:palette['bg-surface-2'],alignItems:'center',justifyContent:'center'}}>
                      <Icon name={method.icon as IconName} size={18} color={palette['brand-primary']}/>
                    </View>
                    <View style={{flex:1,minWidth:0}}>
                      <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:14,color:palette.ink}}>{method.title}</Text>
                      <Text style={{fontSize:11.5,color:palette['ink-secondary']}}>{method.subtitle}</Text>
                    </View>
                    <View style={{paddingHorizontal:8,paddingVertical:3,borderRadius:99,backgroundColor:method.enabled?'#D1FAE5':palette['brand-accent-soft']}}>
                      <Text style={{fontSize:10,fontFamily:'PlusJakartaSans_700Bold',color:method.enabled?'#047857':'#92400E'}}>{method.badge}</Text>
                    </View>
                  </Pressable>;
                })}
                <View style={{marginTop:4,gap:8}}>
                  <Text style={{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}}>Add payment method</Text>
                  <SavedCards cards={savedCards} onChange={setSavedCards} mode="rider" onCardAdded={()=>{setPaymentMethod('card');}}/>
                </View>
              </>:bookingPanel==='note'?<>
                <Text style={styles.body}>Send a special note to your driver</Text>
                <TextInput style={[styles.input,{minHeight:64}]} placeholder="Type your note here (e.g. near gate, wearing blue)" placeholderTextColor={palette['ink-secondary']} value={driverNote} onChangeText={setDriverNote} maxLength={120}/>
                <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',fontSize:13.5,marginTop:4}]}>Secondary mobile number (optional)</Text>
                <TextInput style={styles.input} keyboardType="phone-pad" placeholder="+94 77 ..." placeholderTextColor={palette['ink-secondary']} value={secondaryPhone} onChangeText={setSecondaryPhone} maxLength={16}/>
                <Text style={[styles.muted,{fontSize:12}]}>The driver will call this number if you are unavailable.</Text>
                <Button label="Done" onPress={()=>setBookingPanel(undefined)}/>
              </>:bookingPanel==='promo'?<>
                <View style={{padding:14,borderRadius:20,backgroundColor:palette['brand-accent'],gap:10}}>
                  <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:13.5,color:palette.ink}}>Add or select your promo codes here</Text>
                  <View style={{flexDirection:'row',gap:8,alignItems:'center',backgroundColor:'white',borderRadius:14,paddingHorizontal:10,paddingVertical:4}}>
                    <TextInput accessibilityLabel={t('promo')} style={{flex:1,minHeight:40,fontSize:14,color:palette.ink}} placeholder="Enter promo code" placeholderTextColor={palette['ink-secondary']} value={promo} onChangeText={setPromo} autoCapitalize="characters" maxLength={24} editable={!busy}/>
                    <Pressable disabled={busy||stale||!promo.trim()} onPress={()=>void action(async()=>{const applied=await request<Partial<Quote>>('promotions/preview',{quoteId:quote.id,code:promo});applyDiscount({...quote,...applied});setBookingPanel(undefined);})}
                      style={{paddingHorizontal:14,paddingVertical:8,borderRadius:10,backgroundColor:palette['brand-accent-soft']}}>
                      <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:12.5,color:palette.ink}}>Add</Text>
                    </Pressable>
                  </View>
                </View>
                {!!quote.discountMinor&&<Button secondary label={t('removePromo')} disabled={busy||stale} onPress={()=>void action(async()=>{const applied=await request<Partial<Quote>>('promotions/preview',{quoteId:quote.id,code:null});applyDiscount({...quote,...applied});setPromo('');})}/>}
                {availablePromos.filter(p=>!p.categoryCode||p.categoryCode===quote.categoryCode).map(p=>{
                  const applied=quote.promotionCode===p.code;
                  const title=p.fixedMinor>0?`${fare(p.fixedMinor)} OFF on Yamu Rides`:`${p.percent}% OFF on Yamu Rides`;
                  return <View key={p.code} style={{padding:14,borderRadius:18,borderWidth:1,borderColor:applied?palette['brand-primary']:palette.border,backgroundColor:applied?'#EDF6F0':'white',gap:8}}>
                    <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:14,color:palette.ink}}>{title}</Text>
                    <Text style={[styles.muted,{fontSize:12}]}>{p.firstRide?'Valid on your first Yamu ride.':'Exclusive Yamu Sri Lanka rider promotion.'}</Text>
                    <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
                      <Text style={{fontFamily:'JetBrainsMono_700Bold',fontSize:14,color:palette['brand-primary']}}>{p.code}</Text>
                      <Pressable disabled={busy||stale} onPress={()=>void action(async()=>{
                        const nextCode=applied?null:p.code;
                        const res=await request<Partial<Quote>>('promotions/preview',{quoteId:quote.id,code:nextCode});
                        applyDiscount({...quote,...res});setPromo(nextCode??'');setBookingPanel(undefined);
                      })} style={{paddingHorizontal:16,paddingVertical:7,borderRadius:999,borderWidth:1.5,borderColor:palette['brand-primary'],backgroundColor:applied?palette['brand-primary']:'white'}}>
                        <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:12,color:applied?'white':palette['brand-primary']}}>{applied?'Applied ✓':'Apply'}</Text>
                      </Pressable>
                    </View>
                  </View>;
                })}
              </>:bookingPanel==='fare'?<>
                {quote.meters != null && <Text style={styles.muted}>{(quote.meters/1000).toFixed(2)} km {t(quote.distanceSource==='road'?'roadLabel':'estimatedLabel')} · {activePkg?fare(quote.baseMinor!)+' · '+packageTerms(activePkg):t(quote.pricingMode==='tiered'?'tierLabel':'baseLabel',{km:quote.firstKmIncluded??1,base:fare(quote.baseMinor!),rate:fare(quote.perKmMinor!)})}</Text>}
                {quote.durationSeconds!=null && <Text style={styles.muted}>{t('travelTime')} · {Math.ceil(quote.durationSeconds/60)} {t('minuteUnit')}</Text>}
                {!!quote.stops?.length && <Text style={styles.body}>{quote.stops.length} intermediate stop(s)</Text>}
                <Text style={styles.body}>{fare(quote.fareMinor)} · {paymentMethod.toUpperCase()}</Text>
                <Text style={styles.muted}>Valid until {new Date(quote.expiresAt).toLocaleTimeString()}</Text>
                {guestName === undefined && !quote.discountMinor && quote.schedule && <Button icon="clock" secondary label={t('bookLater')} disabled={busy || stale} onPress={()=>{setBookingPanel(undefined);setLater(true);}}/>}
              </>:null}
              {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
            </ScrollView>
          </SafeAreaView></Reveal>
        </KeyboardAvoidingView>
      </Modal>}

      {/* CONFIRM PICKUP MODAL (Image 5) */}
      {confirmPickupOpen&&<Modal transparent animationType="none" onRequestClose={()=>{if(!busy)setConfirmPickupOpen(false);}}>
        <SafeAreaView edges={['top','bottom']} style={{flex:1,backgroundColor:'white'}}>
          <View style={{flex:1,position:'relative'}}>
            {draft?.pins.pickup&&<GoogleMap center={draft.pins.pickup} pickup={draft.pins.pickup} height={Math.max(420, 480)} mapType={mapType} onToggleMapType={()=>setMapType(m=>m==='standard'?'hybrid':'standard')} showCenterPin centerPinLabel="Your usual pickup" />}
            <Pressable onPress={()=>setConfirmPickupOpen(false)} style={{position:'absolute',left:14,bottom:14,width:44,height:44,borderRadius:22,backgroundColor:'white',alignItems:'center',justifyContent:'center',shadowColor:'#000',shadowOpacity:0.18,shadowRadius:6,elevation:4}}>
              <View style={{transform:[{rotate:'180deg'}]}}><Icon name="arrow" size={20} color={palette.ink}/></View>
            </Pressable>
          </View>
          <View style={{backgroundColor:'white',borderTopLeftRadius:28,borderTopRightRadius:28,padding:20,gap:14,shadowColor:'#0B3F36',shadowOffset:{width:0,height:-6},shadowOpacity:0.12,shadowRadius:14,elevation:8}}>
            <Text style={[styles.heading,{fontSize:22}]}>Confirm Pickup</Text>
            <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
              <View style={{width:34,height:34,borderRadius:17,backgroundColor:'#E0F2FE',alignItems:'center',justifyContent:'center'}}><Icon name="mapPin" size={17} color="#0284C7"/></View>
              <Text numberOfLines={2} style={{flex:1,fontFamily:'PlusJakartaSans_700Bold',fontSize:14.5,color:palette.ink}}>{locationLabel(quote.pickup,'Your location')}</Text>
            </View>
            <Pressable disabled={expired||busy||stale} onPress={()=>void action(async()=>{
              const booked=await request<Trip>('trips', { quoteId: quote.id, guestName: guestName?.trim() || undefined, additionalRide:additional.current, discountMinor:quote.discountMinor??0, paymentMethod });
              additional.current=false; setConfirmPickupOpen(false); apply(booked);
            })} style={({pressed})=>({minHeight:54,borderRadius:999,backgroundColor:palette['brand-primary'],alignItems:'center',justifyContent:'center',opacity:pressed||busy?0.75:1})}>
              <Text style={{color:'white',fontFamily:'PlusJakartaSans_700Bold',fontSize:16}}>{busy?screenText('uiRequesting'):'Confirm'}</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </Modal>}

      {later && quote.schedule ? <SchedulePicker window={quote.schedule} disabled={expired||busy || stale}
        back={()=>{setLater(false);setError('');}}
        submit={pickupAt=>void action(async()=>{
          const result = await request<Reservation[]>('schedules',{quoteId:quote.id,pickupAt});
          setItems(result); setActivePkg(undefined); setQuote(undefined); setLater(false); setAreaId(undefined); setDraft(undefined);
        })}/> : <>
      <Button label={busy ? screenText('uiRequesting') : 'Book Now'} disabled={expired || busy || stale || (guestName !== undefined && guestName.trim().length > 0 && guestName.trim().length < 2)}
        onPress={() => setConfirmPickupOpen(true)} />
      </>}
    </View></> : chooseCategory ? <>
      {offers[0]?.durationSeconds!=null&&<Text style={styles.muted}>{t('travelTime')} · {Math.ceil(offers[0].durationSeconds/60)} {t('minuteUnit')}</Text>}
      <Reveal duration={230}>{vehiclePicker}</Reveal>
      {!categories.some(c=>offers.some(q=>q.categoryCode===c.code))&&<Text style={styles.error}>{screenText('uiNoVehicleCategoriesAvailableTryAgainShortly')}</Text>}
    </> : <>
      {activePkg&&<Tile icon="close" title={activePkg.name} subtitle={packageTerms(activePkg)+' · '+t('removePackage')} disabled={busy} onPress={()=>setActivePkg(undefined)}/>}
      {!areaPicker&&area?.center&&<PinMap key={area.id+':'+placeRevision} area={{...area,center:area.center}} disabled={busy || stale} initial={draft} onDraft={next=>{setDraft(next);setError('');}}
        categories={categories.filter(c=>!activePkg||c.code===activePkg.categoryCode).map(c=>({code:c.code,name:c.name,icon:categoryIcons[c.code]??'car'}))} selectedCategory={preferredCategory??categories[0]?.code} onCategory={setPreferredCategory}
        onOpenOngoing={()=>setOngoingModal(true)} ongoingCount={activeRides.length}
        onLaterPress={()=>{ if(quote){setLater(true);} else {setError('Select a destination first to schedule for later.');} }}
        guestName={guestName} onGuestNameChange={setGuestName}
        mapType={mapType} onToggleMapType={()=>setMapType(m=>m==='standard'?'hybrid':'standard')}
        quote={(pickup,dropoff,stops,labels)=>{const plan={pins:{pickup,dropoff},stops,labels};setDraft(plan);compareFares(area.id,plan);}} />}
      {/* ONGOING TRIPS MODAL (Image 9) */}
      {ongoingModal&&<Modal transparent animationType="none" onRequestClose={()=>setOngoingModal(false)}>
        <SafeAreaView edges={['top','bottom']} style={{flex:1,backgroundColor:'white'}}>
          <View style={{flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:16,paddingVertical:14,borderBottomWidth:1,borderColor:palette.border}}>
            <Pressable onPress={()=>setOngoingModal(false)} style={{width:38,height:38,borderRadius:19,alignItems:'center',justifyContent:'center'}}><Icon name="close" size={20} color={palette.ink}/></Pressable>
            <Text style={[styles.heading,{fontSize:19}]}>Ongoing</Text>
          </View>
          {activeRides.length>0 ? <ScrollView contentContainerStyle={{padding:16,gap:10}}>
            {activeRides.map(item=><Tile key={item.id} icon="car" title={item.guestName??t('myRide')} subtitle={locationLabel(item.dropoff,t('destinationPin'))+' · '+t(item.status)} disabled={busy} onPress={()=>{additional.current=false;apply(item);setOngoingModal(false);}}/>)}
          </ScrollView> : <View style={{flex:1,alignItems:'center',justifyContent:'center',padding:32,gap:14}}>
            <View style={{width:72,height:72,borderRadius:22,backgroundColor:'#F4F1EA',alignItems:'center',justifyContent:'center'}}><Icon name="receipt" size={34} color="#A8B3B0"/></View>
            <Text style={[styles.muted,{fontSize:15,textAlign:'center'}]}>You have no ongoing trips at the moment</Text>
          </View>}
        </SafeAreaView>
      </Modal>}
      {!activePkg&&mapAreas.length>0&&packages.length>0&&<View style={[styles.card,{gap:10}]}>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
          <Text style={styles.heading}>{t('packageList')}</Text>
          <Text style={[styles.muted,{fontSize:11}]}>{screenText('uiSriLanka')}</Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:10}}>
          {packages.map(pkg=><Pressable key={pkg.id} accessibilityRole="button" onPress={()=>setSelectedPkg(pkg)}
            style={({pressed})=>({width:210,padding:13,borderRadius:16,backgroundColor:palette['bg-surface-2'],borderWidth:1.5,borderColor:palette.border,gap:5,opacity:pressed?0.8:1})}>
            <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}>
              <View style={{paddingHorizontal:8,paddingVertical:2,borderRadius:99,backgroundColor:pkg.kind==='outstation'?'#E4F3EB':palette['brand-accent-soft']}}>
                <Text style={{fontSize:10,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary'],textTransform:'uppercase'}}>{t(pkg.kind)}</Text>
              </View>
              <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:palette['ink-secondary']}}>{pkg.hours} {t('packageHour')} · {pkg.includedKm} km</Text>
            </View>
            <Text numberOfLines={1} style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',fontSize:14}]}>{pkg.name}</Text>
            <Text style={{fontFamily:'Fraunces_700Bold',fontSize:16,color:palette['brand-primary']}}>{fare(pkg.baseFareMinor)}</Text>
            <Text numberOfLines={2} style={[styles.muted,{fontSize:11}]}>{pkg.description}</Text>
          </Pressable>)}
        </ScrollView>
      </View>}
      {selectedPkg&&<Modal transparent animationType="none" onRequestClose={()=>setSelectedPkg(undefined)}>
        <View style={{flex:1,backgroundColor:'rgba(11,63,54,.48)',justifyContent:'flex-end'}}>
          <Reveal duration={240}><SafeAreaView edges={['bottom']} accessibilityViewIsModal style={{backgroundColor:palette['bg-surface'],borderTopLeftRadius:28,borderTopRightRadius:28,padding:18,gap:12}}>
            <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8}}>
              <Text accessibilityRole="header" style={[styles.heading,{flex:1}]}>{selectedPkg.name}</Text>
              <Pressable accessibilityRole="button" onPress={()=>setSelectedPkg(undefined)} style={{width:44,height:44,alignItems:'center',justifyContent:'center'}}><Icon name="close"/></Pressable>
            </View>
            <Text style={[styles.title,{color:palette['brand-primary']}]}>{fare(selectedPkg.baseFareMinor)}</Text>
            <Text style={styles.body}>{packageTerms(selectedPkg)}</Text>
            {!!selectedPkg.description&&<Text style={styles.muted}>{selectedPkg.description}</Text>}
            <Button icon="car" label={t('setPackageRoute')} disabled={busy||stale} onPress={()=>{
              setActivePkg(selectedPkg);setPreferredCategory(selectedPkg.categoryCode);setOffers([]);setSelectedPkg(undefined);
              if(!area) setAreaPicker(true);else setAreaId(area.id);
            }}/>
          </SafeAreaView></Reveal>
        </View>
      </Modal>}
      {!areaId&&<Upcoming items={items} disabled={busy || stale} cancel={id=>void action(async()=>{
        setItems(await request<Reservation[]>('schedules/'+id+'/cancel',{}));
      })}/>}
      {!areaPicker&&!area&&mapAreas.length>0&&<Tile icon="search" title={t('whereTo')} subtitle={t('searchOrMap')} disabled={busy||stale} onPress={begin}/>}
      {areaPicker&&<><Text style={styles.heading}>{screenText('uiChooseYourServiceArea')}</Text>{mapAreas.map(item=><Tile key={item.id} icon="pin" title={item.pickup} subtitle={screenText('uiChooseAnySupportedPickupAndDestination')} disabled={busy||stale} onPress={()=>{setAreaId(item.id);setAreaPicker(false);}}/>)}</>}
      {!mapAreas.length&&<Text style={styles.muted}>{loaded?screenText('uiMapBookingIsCurrentlyUnavailable'):screenText('uiCheckingServiceCoverage')}</Text>}
      {!activePkg&&!areaPicker&&!areaId&&routes.filter(route=>!route.center).map(route=><Tile key={route.id} icon="route" title={route.pickup+' → '+route.dropoff} subtitle={screenText('uiFixedFareService')} disabled={busy||stale} onPress={()=>{compareFares(route.id);}}/>)}

    </>}
    {!planning&&(!trip||!['assigned','arrived','in_progress'].includes(trip.status))&&<Safety/>}
  </>;
}

function LocalRiderShell(){
  const [selection,setSelection]=useState<PlaceSelection>();
  const [rebook,setRebook]=useState<RebookDraft>();
  return <Shell role="rider" onChoosePlace={value=>{setSelection(value);return true;}} onRebook={draft=>{setRebook(draft);return true;}}><Rider selection={selection} onSelectionHandled={()=>setSelection(undefined)} rebook={rebook} onRebookHandled={()=>setRebook(undefined)}/></Shell>;
}

export default function App() {
  const [loaded,error]=useFonts({Fraunces_700Bold,Fraunces_800ExtraBold,PlusJakartaSans_400Regular,PlusJakartaSans_500Medium,PlusJakartaSans_700Bold,JetBrainsMono_700Bold});
  if(!loaded&&!error)return null;
  return <LanguageProvider><LocalRiderShell/></LanguageProvider>; }
