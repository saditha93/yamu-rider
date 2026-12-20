import {useFonts} from 'expo-font';
import {Fraunces_700Bold,Fraunces_800ExtraBold} from '@expo-google-fonts/fraunces';
import {PlusJakartaSans_400Regular,PlusJakartaSans_500Medium,PlusJakartaSans_700Bold} from '@expo-google-fonts/plus-jakarta-sans';
import {JetBrainsMono_700Bold} from '@expo-google-fonts/jetbrains-mono';
import {LanguageProvider,useLanguage} from './Language';
import {PickupWait} from './PickupWait';
import {HeritageHero,Icon,Reveal,type IconName,RouteSummary,Tile,StatusIllustration} from './Design';
import {Safety} from './Safety';
import {TripChat} from './TripChat';
import {TripSharing} from './TripSharing';
import { RouteEditor } from './RouteEditor';
import {TrafficEta} from './TrafficEta';
import { SchedulePicker, Upcoming, pickupTime, type Reservation, type Window } from './Schedules';
import { Rating } from './History';
import { DriverMap, PinMap, type Area, type RideDraft } from './PinMap';
import { useEffect, useCallback, useRef, useState } from 'react';
import { AppState, BackHandler, Linking, Pressable, Text, TextInput, View } from 'react-native';
import { fare, request, type Trip } from './client';
import { Button, CashReceipt, Shell, styles, useForegroundRefresh } from './Shell';

type Route = Area & { dropoff: string };
type Category={code:string;name:string;seats:number;multiplier:number};
const categoryIcons:Record<string,IconName>={tuk:'tuk',flex:'car',economy:'car',standard:'car',car:'car',van:'van',xl:'van'};
const categoryAccents:Record<string,string>={tuk:'#10B981',flex:'#0EA5E9',economy:'#0EA5E9',standard:'#FFB82E',car:'#FFB82E',van:'#7C3AED',xl:'#7C3AED'};

type Quote = Route & { originalFareMinor?:number;discountMinor?:number;promotionCode?:string|null; categoryName?:string;categoryCode?:string; stops?:{latitude:number;longitude:number}[]; schedule?: Window; fareMinor: number; expiresAt: string; meters?: number; distanceSource?:string; durationSeconds?:number; baseMinor?: number; perKmMinor?: number };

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
    return <Text style={styles.muted}>Waiting for a fresh driver position.</Text>;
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
    <DriverMap point={point} />
    <Text style={styles.muted}>Driver position at {new Date(captured).toLocaleTimeString()}</Text>
    <Button icon="navigation" secondary label="View driver on map" onPress={openMap} />
    {!!error && <Text style={styles.error}>{error}</Text>}
  </>;
}

function PickupCheck({ trip, stale }: { trip: Trip; stale: boolean }) {
  const {t}=useLanguage();
  const identity = trip.pickupIdentity;
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active') setConfirmed(false);
    });
    return () => listener.remove();
  }, []);
  if (!identity) return <Text style={styles.error}>Vehicle details unavailable. Wait for confirmation before boarding.</Text>;
  return <View style={{ backgroundColor: '#edf4ef', borderRadius: 16, padding: 15, gap: 9 }}>
    <Text style={styles.heading}>Your driver · {identity.name}</Text>
    <Text style={styles.body}>{identity.colour} {identity.vehicle}</Text>
    <Text accessibilityLabel={'Registration plate ' + identity.plate.split('').join(' ')}
      style={{ color: '#123a34', backgroundColor: '#ffda8b', alignSelf: 'flex-start', paddingHorizontal: 12,
        paddingVertical: 6, borderRadius: 8, fontWeight: '800', fontSize: 26, letterSpacing: 2 }}>{identity.plate}</Text>
    {trip.status !== 'in_progress' && <>
      <Text style={styles.muted}>{trip.guestName ? 'Ask your passenger to check the vehicle and plate before boarding. If they differ, keep the PIN private and cancel the ride.' : 'Check the vehicle and plate before boarding. If they differ, keep your PIN private and cancel the ride.'}</Text>
      {trip.status === 'arrived' && !!trip.pickupPin && !stale && (confirmed
        ? <><Text style={styles.body}>{trip.guestName ? 'Give this PIN to your guest after they confirm the vehicle.' : 'Tell your driver this pickup PIN'}</Text><Text style={styles.pin}>{trip.pickupPin}</Text>
          <Button secondary label={t('hidePin')} onPress={() => setConfirmed(false)} /></>
        : <Button label={t('showPin')} onPress={() => setConfirmed(true)} />)}
    </>}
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
    : 'Checking final search result…'}</Text>;
}

function CancelRide({ disabled, cancel, cancellationMinor }: { disabled: boolean; cancel: (reason: string) => void; cancellationMinor:number }) {
  const {t}=useLanguage();
  const [open, setOpen] = useState(false);
  if (!open) return <Button icon="close" secondary disabled={disabled} label={t('cancelRide')} onPress={() => setOpen(true)} />;
  return <View style={{ gap: 9 }}>
    <Text style={styles.heading}>{t('cancelQuestion')}</Text>
    <Text style={styles.muted}>Choose a reason to cancel this ride.</Text>
    {cancellationMinor>0&&<Text style={styles.body}>Plans changed · {fare(cancellationMinor)} cancellation fee will be assessed.</Text>}
    {([['Plans changed','plansChanged'],['Wait too long','longWait'],['Wrong pickup','wrongPickup'],['Vehicle mismatch','vehicleMismatch'],['Other','other']] as const).map(([reason,label]) =>
      <Button key={reason} secondary disabled={disabled} label={t(label)} onPress={() => cancel(reason)} />)}
    <Button disabled={disabled} label={t('keepRide')} onPress={() => setOpen(false)} />
  </View>;
}

function Rider() {
  const {t}=useLanguage();
  const [trip, setTrip] = useState<Trip>();
  const [activeRides,setActiveRides]=useState<Trip[]>([]);
  const [maxRides,setMaxRides]=useState(1);
  const additional=useRef(false);
  const ride = useRef<Trip | undefined>(undefined);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [later,setLater] = useState(false);
  const [items,setItems] = useState<Reservation[]>([]);
  const revision = useRef(0);
  const [quote, setQuote] = useState<Quote>();
  const [promo,setPromo]=useState('');
  const [guestName, setGuestName] = useState<string>();
  const [areaId, setAreaId] = useState<string>();
  const [categories,setCategories]=useState<Category[]>([]);
  const [chooseCategory,setChooseCategory]=useState(false);
  const categoryRoute=useRef<string|undefined>(undefined);
  const [draft,setDraft]=useState<RideDraft>();
  const mapAreas=routes.filter(item=>item.center);
  const [areaPicker,setAreaPicker]=useState(false);
  const area = routes.find(item=>item.id===areaId);
  const [loaded, setLoaded] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);

  function apply(value: Trip) {
    if (ride.current?.id === value.id && ride.current.version > value.version) return;
    ride.current = value;
    setTrip(value);
    setActiveRides(items=>[...items.filter(item=>item.id!==value.id),...(!['completed','cancelled'].includes(value.status)?[value]:[])]);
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
        const [available,vehicleCategories]=await Promise.all([request<Route[]>('routes',undefined,signal),request<Category[]>('categories',undefined,signal)]);
        if(signal.aborted||pending.current||ride.current!==observed)return;
        setRoutes(available);setCategories(vehicleCategories);
        if (!['completed', 'cancelled'].includes(observed.status)) {
          const latest = await request<Trip>('trips/' + observed.id, undefined, signal);
          if (!signal.aborted && ride.current === observed && !pending.current) apply(latest);
        }
      } else {
        const started = revision.current;
        const [available, reservations, vehicleCategories] = await Promise.all([
          request<Route[]>('routes', undefined, signal),
          request<Reservation[]>('schedules', undefined, signal).catch(()=>null),
          request<Category[]>('categories',undefined,signal).catch(()=>null),
        ]);
        if (!signal.aborted && !ride.current && !pending.current) {
          if (active.trip&&!additional.current) apply(active.trip);
          if (started===revision.current && reservations) setItems(reservations);
          setRoutes(available);
          if(vehicleCategories)setCategories(vehicleCategories);
        }
      }
      if (!signal.aborted) { setLoaded(true); setStale(false); }
    } catch { if (!signal.aborted) setStale(true); }
  }, []);
  useForegroundRefresh(refresh);

  async function action(work: () => Promise<void>) {
    if (pending.current) return;
    revision.current++; setError(''); pending.current = true; setBusy(true);
    try { await work(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not update your ride.'); }
    finally { pending.current = false; setBusy(false); }
  }
  function back(){
    if(busy)return;
    setError('');
    if(later){setLater(false);return;}
    if(quote){setQuote(undefined);setChooseCategory(true);return;}
    if(chooseCategory){setChooseCategory(false);return;}
    if(areaId){setAreaId(undefined);setDraft(undefined);setAreaPicker(mapAreas.length>1);if(additional.current&&mapAreas.length<=1){additional.current=false;const first=activeRides[0];if(first)apply(first);}return;}
    setAreaPicker(false);
    if(additional.current){additional.current=false;const first=activeRides[0];if(first)apply(first);}
  }
  useEffect(()=>{
    if(trip||(!areaId&&!quote&&!areaPicker&&!chooseCategory))return;
    const subscription=BackHandler.addEventListener('hardwareBackPress',()=>{back();return true;});
    return()=>subscription.remove();
  },[trip,areaId,quote,later,areaPicker,busy,chooseCategory]);
  const planning=!trip&&(!!areaId||!!quote||areaPicker||chooseCategory);
  function begin(){setError('');setGuestName(additional.current?'':undefined);setDraft(undefined);if(mapAreas.length===1)setAreaId(mapAreas[0].id);else setAreaPicker(true);}
  return <>
    {planning?<View style={{flexDirection:'row',alignItems:'center',gap:12}}><Pressable accessibilityRole="button" accessibilityLabel={t('back')} disabled={busy} onPress={back} style={{width:52,height:52,borderRadius:17,backgroundColor:'white',alignItems:'center',justifyContent:'center'}}><View style={{transform:[{rotate:'180deg'}]}}><Icon name="arrow" size={28}/></View></Pressable><Text accessibilityRole="header" style={[styles.title,{flex:1}]}>{later?t('schedule'):quote?t('confirm'):chooseCategory?t('vehicle'):t('plan')}</Text></View>:<Reveal key={trip?.status??"home"}><Text accessibilityRole="header" style={styles.title}>{trip?t(trip.status):t('whereTo')}</Text></Reveal>}

    {stale && <Text accessibilityRole="alert" style={styles.error}>{t('stale')}</Text>}
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    {!planning&&activeRides.length>0&&<View style={styles.card}>
      <Text style={styles.heading}>{t('activeRides')} · {activeRides.length}</Text>
      {activeRides.map(item=><Tile key={item.id} icon="car" title={item.guestName??t('myRide')} subtitle={item.dropoff+' · '+t(item.status)} disabled={busy} onPress={()=>{additional.current=false;apply(item);}}/>)}
      {trip&&activeRides.length<maxRides&&routes.length>0&&<Button secondary label={t('anotherPassenger')} disabled={busy||stale} onPress={()=>{additional.current=true;ride.current=undefined;setTrip(undefined);setQuote(undefined);setAreaId(undefined);setDraft(undefined);setChooseCategory(false);setLater(false);begin();}}/>}
    </View>}
    {trip ? <View key={trip.id} style={styles.card}>
      <Text style={styles.muted}>{t('trip')}</Text>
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
      {['assigned','arrived','in_progress'].includes(trip.status) && <><TripChat key={'chat:'+trip.id} id={trip.id}/><TripSharing key={'share:'+trip.id} id={trip.id}/></>}
      {trip.status === 'completed' ? <><CashReceipt trip={trip} /><Rating key={trip.id} id={trip.id} /></> :
        <Text style={styles.body}>{fare(trip.fareMinor)} · {t('cash')}</Text>}
      {['assigned', 'arrived', 'in_progress'].includes(trip.status) &&
        <PickupCheck key={trip.id + ':' + trip.status + ':' + stale} trip={trip} stale={stale} />}
      {!stale && ['assigned','arrived','in_progress'].includes(trip.status) && (trip.driverLocation
        ? <DriverPosition key={"driver-position:"+trip.id} point={trip.driverLocation} />
        : <Text style={styles.muted}>Driver location unavailable. Trip updates will still appear here.</Text>)}
      {trip.status === 'requested' && <><StatusIllustration kind="car" title="Finding your taxi" subtitle="Looking for a nearby driver" animate={!stale}/><SearchTimer trip={trip}/></>}
      {trip.status === 'cancelled' && !!trip.cancellationReason && <Text style={styles.body}>{trip.cancellationReason === 'No driver available'
        ? 'No driver accepted in time. You can try again.' : 'Reason · ' + trip.cancellationReason}</Text>}
      {['requested','assigned','arrived'].includes(trip.status) && <CancelRide key={trip.id + trip.status}
        cancellationMinor={trip.status==='arrived'?trip.pickupPolicy?.cancel_minor??0:0} disabled={busy || stale} cancel={reason => void action(async () => apply(await request<Trip>('trips/' + trip.id + '/cancel', { reason })))} />}
      {['completed','cancelled'].includes(trip.status) && <Button icon="car" label={t('anotherRide')} onPress={() => { additional.current=false; ride.current = undefined; setLater(false); setTrip(undefined); setQuote(undefined); setAreaId(undefined); setDraft(undefined); }} />}
    </View> : quote ? <View style={styles.card}>
      <RouteSummary pickup={quote.pickup} dropoff={quote.dropoff}/>
      <Text style={styles.heading}>{quote.categoryName??"Standard taxi"}</Text>
      {quote.meters != null && <Text style={styles.muted}>{(quote.meters/1000).toFixed(3)} km {quote.distanceSource==="road"?"by road":"straight-line"} · {fare(quote.baseMinor!)} base + {fare(quote.perKmMinor!)} per km</Text>}
      {quote.durationSeconds!=null && <Text style={styles.muted}>Estimated travel time · {Math.ceil(quote.durationSeconds/60)} min</Text>}
      {!!quote.stops?.length && <Text style={styles.body}>{quote.stops.length} intermediate stop(s)</Text>}
      <Text style={styles.body}>{fare(quote.fareMinor)} · {t('cashAtDropoff')}</Text>
      <Text style={styles.muted}>Valid until {new Date(quote.expiresAt).toLocaleTimeString()}</Text>
      {!later&&<>
        <Text style={styles.heading}>{t('promo')}</Text>
        <TextInput accessibilityLabel={t('promo')} style={styles.input} value={promo} onChangeText={setPromo} autoCapitalize="characters" maxLength={24} editable={!busy}/>
        <Button secondary label={t('applyPromo')} disabled={busy||stale||!promo.trim()} onPress={()=>void action(async()=>{const applied=await request<Partial<Quote>>('promotions/preview',{quoteId:quote.id,code:promo});setQuote({...quote,...applied});})}/>
        {!!quote.discountMinor&&<><Text style={styles.body}>{t('originalFare')} {fare(quote.originalFareMinor??quote.fareMinor)} · {t('discount')} {fare(quote.discountMinor)}</Text><Button secondary label={t('removePromo')} disabled={busy||stale} onPress={()=>void action(async()=>{const applied=await request<Partial<Quote>>('promotions/preview',{quoteId:quote.id,code:null});setQuote({...quote,...applied});setPromo('');})}/></>}
      </>}
      {later && quote.schedule ? <SchedulePicker window={quote.schedule} disabled={busy || stale}
        back={()=>{setLater(false);setError('');}}
        submit={pickupAt=>void action(async()=>{
          const result = await request<Reservation[]>('schedules',{quoteId:quote.id,pickupAt});
          setItems(result); setQuote(undefined); setLater(false); setAreaId(undefined); setDraft(undefined);
        })}/> : <>
      <Button secondary label={guestName === undefined ? t('bookGuest') : t('bookSelf')}
        disabled={busy || stale || additional.current} onPress={() => { setError(''); setGuestName(guestName === undefined ? '' : undefined); }} />
      {guestName !== undefined && <>
        <Text style={styles.heading}>{t('passenger')}</Text>
        <TextInput accessibilityLabel={t('passenger')} style={styles.input} autoCapitalize="words"
          maxLength={60} editable={!busy} value={guestName} onChangeText={setGuestName} />
        <Text style={styles.muted}>You’ll receive trip updates. Share the car details and pickup PIN with your passenger. They pay cash.</Text>
      </>}
      {guestName === undefined && !quote.discountMinor && quote.schedule && <Button icon="clock" secondary label={t('bookLater')} disabled={busy || stale} onPress={()=>setLater(true)}/>}
      <Button icon="car" label={busy ? 'Requesting…' : t('book')} disabled={busy || stale || (guestName !== undefined && guestName.trim().length < 2)}
        onPress={() => void action(async () => {const booked=await request<Trip>('trips', { quoteId: quote.id, guestName: guestName?.trim(), additionalRide:additional.current,discountMinor:quote.discountMinor??0 });additional.current=false;apply(booked);})} />
      <Button secondary label="Change vehicle" disabled={busy} onPress={back}/>
      </>}
    </View> : chooseCategory ? <>
      <Text style={styles.muted}>Choose a vehicle for your ride.</Text>
      {categories.map(c=><Tile key={c.code} icon={categoryIcons[c.code]??'car'} accent={categoryAccents[c.code]} title={c.name} subtitle={c.seats+' passengers · '+c.multiplier+'% of standard fare'} disabled={busy||stale} onPress={()=>void action(async()=>{
        const routeId=categoryRoute.current;
        if(area?.center&&draft?.pins.pickup&&draft.pins.dropoff)setQuote(await request<Quote>('map-quotes',{routeId:area.id,categoryCode:c.code,pickup:draft.pins.pickup,dropoff:draft.pins.dropoff,stops:draft.stops,...draft.labels}));
        else if(routeId)setQuote(await request<Quote>('quotes',{routeId,categoryCode:c.code}));
        setChooseCategory(false);
      })}/>)}
      {!categories.length&&<Text style={styles.error}>No vehicle categories available. Try again shortly.</Text>}
    </> : area?.center ? <>
      <PinMap key={area.id} area={{...area,center:area.center}} disabled={busy || stale} initial={draft} onDraft={setDraft}
        quote={(pickup,dropoff,stops,labels)=>{setDraft({pins:{pickup,dropoff},stops,labels});categoryRoute.current=undefined;setChooseCategory(true);}} />
      <Button secondary label="Back" disabled={busy} onPress={back}/>
    </> : <>
      <Upcoming items={items} disabled={busy || stale} cancel={id=>void action(async()=>{
        setItems(await request<Reservation[]>('schedules/'+id+'/cancel',{}));
      })}/>
      {!areaPicker&&<HeritageHero icon="car" title={t('riderWelcome')}>
        <Tile icon="search" title={t('whereTo')} subtitle={t('searchOrMap')} disabled={busy||stale||!mapAreas.length} onPress={begin}/>
      </HeritageHero>}
      {areaPicker&&<><Text style={styles.heading}>Choose your service area</Text>{mapAreas.map(item=><Tile key={item.id} icon="pin" title={item.pickup} subtitle="Choose any supported pickup and destination" disabled={busy||stale} onPress={()=>{setAreaId(item.id);setAreaPicker(false);}}/>)}</>}
      {!mapAreas.length&&<Text style={styles.muted}>{loaded?'Map booking is currently unavailable.':'Checking service coverage…'}</Text>}
      {!areaPicker&&routes.filter(route=>!route.center).map(route=><Tile key={route.id} icon="route" title={route.pickup+' → '+route.dropoff} subtitle="Fixed fare service" disabled={busy||stale} onPress={()=>{categoryRoute.current=route.id;setChooseCategory(true);}}/>)}

    </>}
    {!planning&&<Safety tripId={trip&&['assigned','arrived','in_progress'].includes(trip.status)?trip.id:undefined}/>}
  </>;
}

export default function App() {
  const [loaded,error]=useFonts({Fraunces_700Bold,Fraunces_800ExtraBold,PlusJakartaSans_400Regular,PlusJakartaSans_500Medium,PlusJakartaSans_700Bold,JetBrainsMono_700Bold});
  if(!loaded&&!error)return null;
  return <LanguageProvider><Shell role="rider"><Rider /></Shell></LanguageProvider>; }
