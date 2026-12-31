import {localized as screenText} from './Language';
import { useLanguage } from './Language';
import { BrandEmblem, Icon, type IconName } from './Design';
import { GoogleMap, googleMapsEnabled, decodeRoute } from './GoogleMap';
import { request } from './client';
import { useEffect, useRef, useState } from 'react';
import {
  Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable,
  ScrollView, StatusBar, Text, TextInput, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import * as Location from 'expo-location';
import { currentPosition } from './position';
import { styles } from './Ui';

export type Point = { latitude: number; longitude: number };
export type Area = { id: string; pickup: string; center?: Point; radiusKm?: number };
type Stops = { pickup?: Point; dropoff?: Point };
const pointKey = (point: Point) => `${point.latitude.toFixed(5)},${point.longitude.toFixed(5)}`;
const isGeneric = (label?: string) =>
  !label || ['Current location', 'Your location', 'Location fetched', 'Recent destination', 'Selected on map'].includes(label)
  || /^[-+]?\d+(\.\d+)?,\s*[-+]?\d+(\.\d+)?$/.test(label);

export type RideDraft = {
  pins: Stops;
  stops: Point[];
  labels: { pickupLabel?: string; dropoffLabel?: string; returnStopLabel?: string };
  tripMode?: 'one_way' | 'return';
};
export function swapRoute(draft:RideDraft):RideDraft{
  const {pickup,dropoff}=draft.pins;
  if(draft.tripMode==='return'||!pickup||!dropoff)return draft;
  return {...draft,pins:{pickup:dropoff,dropoff:pickup},
    labels:{...draft.labels,pickupLabel:draft.labels.dropoffLabel,dropoffLabel:draft.labels.pickupLabel}};
}

export function addStop(draft:RideDraft,point:Point){
  return draft.tripMode==='return'?[point]:draft.stops.length<3?[...draft.stops,point]:draft.stops;
}

type Suggestion = Point & { label: string; subtitle?: string; category?: string; distanceKm?: number };

const INTENT_CHIPS = [
  { label: 'Hospital', query: 'hospital' },
  { label: 'Station', query: 'railway station' },
  { label: 'Bus Stand', query: 'bus stand' },
  { label: 'Temple', query: 'temple' },
  { label: 'Hotel', query: 'hotel' },
  { label: 'Food', query: 'restaurant' },
  { label: 'Bank / ATM', query: 'bank atm' },
] as const;

const LOCAL_SYNONYMS: Record<string, string[]> = {
  train: ['railway', 'station', 'stn'], rail: ['railway', 'station'], stn: ['station'],
  hosp: ['hospital', 'clinic', 'medical'], doc: ['hospital', 'clinic'],
  bus: ['bus stand', 'terminal', 'ctb'], food: ['restaurant', 'cafe', 'bakery'],
  stay: ['hotel', 'resort', 'villa'], mkt: ['market', 'supermarket'],
};

function fuzzyLocalMatch(label: string, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const hay = label.toLowerCase();
  if (hay.includes(q)) return true;
  return q.split(/\s+/).filter(Boolean).every(tok => {
    if (hay.includes(tok)) return true;
    const syns = LOCAL_SYNONYMS[tok];
    return Boolean(syns && syns.some(s => hay.includes(s)));
  });
}

// Pure-JS Open Location Code (Google Plus Code) full global decoder (e.g. 6JRXWVG6+RF)
const OLC_ALPHA = '23456789CFGHJMPQRVWX';
function decodeFullPlusCode(raw: string): Point | null {
  const m = raw.toUpperCase().match(/\b([23456789CFGHJMPQRVWX]{8}\+[23456789CFGHJMPQRVWX]{2,3})\b/);
  if (!m) return null;
  const clean = m[1].replace('+', '');
  let lat = 0, lng = 0;
  let latRes = 20, lngRes = 20;
  for (let i = 0; i < 10; i += 2) {
    const lv = OLC_ALPHA.indexOf(clean[i]);
    const gv = OLC_ALPHA.indexOf(clean[i + 1]);
    if (lv < 0 || gv < 0) return null;
    lat += lv * latRes;
    lng += gv * lngRes;
    if (i < 8) { latRes /= 20; lngRes /= 20; }
  }
  lat -= 90;
  lng -= 180;
  if (clean.length === 11) {
    const extra = OLC_ALPHA.indexOf(clean[10]);
    if (extra >= 0) {
      lat += Math.floor(extra / 4) * (latRes / 5);
      lng += (extra % 4) * (lngRes / 4);
      latRes /= 5; lngRes /= 4;
    }
  }
  const latitude = lat + latRes / 2;
  const longitude = lng + lngRes / 2;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude };
}

// Parse pasted Google Maps URLs, raw coordinates (lat, lng), or full Plus Codes
function parsePastedLocation(raw: string): (Point & { label: string; kind: string }) | null {
  const text = raw.trim();
  if (!text) return null;
  const urlPatterns = [
    /@(-?\d{1,2}\.\d{3,}),\s*(-?\d{1,3}\.\d{3,})/,
    /[?&](?:q|ll|destination|center)=(-?\d{1,2}\.\d{3,}),\s*(-?\d{1,3}\.\d{3,})/,
    /!3d(-?\d{1,2}\.\d{3,})!4d(-?\d{1,3}\.\d{3,})/,
    /^(-?\d{1,2}\.\d{3,})[\s,]+(-?\d{1,3}\.\d{3,})$/,
  ];
  for (const re of urlPatterns) {
    const m = text.match(re);
    if (m) {
      const latitude = Number(m[1]), longitude = Number(m[2]);
      if (Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
        return {
          latitude,
          longitude,
          label: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
          kind: text.includes('http') ? 'Pasted Map Link' : 'Coordinates',
        };
      }
    }
  }
  const plus = decodeFullPlusCode(text);
  if (plus) {
    const code = text.toUpperCase().match(/[23456789CFGHJMPQRVWX]{8}\+[23456789CFGHJMPQRVWX]{2,3}/)?.[0] ?? 'Plus Code';
    return { ...plus, label: `Plus Code ${code}`, kind: 'Google Plus Code' };
  }
  return null;
}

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

const emptyDraft: RideDraft = { pins: {}, stops: [], labels: {}, tripMode: 'one_way' };
function km(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const dLat = (a.latitude - b.latitude) * rad;
  const dLon = (a.longitude - b.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function PinMap({
  area, disabled, quote, initial, onDraft,
  categories = [], selectedCategory, onCategory,
  onOpenOngoing, ongoingCount = 0,
  onLaterPress, guestName, onGuestNameChange,
  mapType = 'standard', onToggleMapType,
  onBackPress,
}: {
  area: Area & { center: Point };
  disabled: boolean;
  initial?: RideDraft;
  onDraft: (draft: RideDraft) => void;
  categories?: { code: string; name: string; icon: IconName }[];
  selectedCategory?: string;
  onCategory?: (code: string) => void;
  onOpenOngoing?: () => void;
  ongoingCount?: number;
  onLaterPress?: () => void;
  guestName?: string;
  onGuestNameChange?: (name: string | undefined) => void;
  mapType?: 'standard' | 'hybrid';
  onToggleMapType?: () => void;
  onBackPress?: () => void;
  quote: (pickup: Point, dropoff: Point, stops: Point[], labels: RideDraft['labels']) => void;
}) {
  const { t } = useLanguage();
  const { height } = useWindowDimensions();
  const fullMapHeight = Math.max(540, Math.round(height - 92));

  const [tripMode, setTripMode] = useState<'one_way' | 'return'>(initial?.tripMode ?? 'one_way');
  const [active, select] = useState<'pickup' | 'dropoff' | 'stop'>(initial?.pins.pickup ? 'dropoff' : 'pickup');
  const [draft, setDraft] = useState<RideDraft>(initial ?? emptyDraft);
  const { pins, stops, labels } = draft;
  const [userGps, setUserGps] = useState<Point>();
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(false);
  const [showPasteTip, setShowPasteTip] = useState(true);
  const [friendOpen, setFriendOpen] = useState(guestName !== undefined);
  const [savedModalOpen, setSavedModalOpen] = useState(false);
  const [saveAlias, setSaveAlias] = useState('');
  const [saveLine1, setSaveLine1] = useState('');
  const [saveLine2, setSaveLine2] = useState('');
  const [saveBusy, setSaveBusy] = useState(false);
  const [saved, setSaved] = useState<Suggestion[]>([]);
  const [remote, setRemote] = useState<Suggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [focus, setFocus] = useState<Point>();
  const [nearby, setNearby] = useState<{ drivers: (Point & { categoryCode: string; etaMinutes: number })[]; nearestEtaMinutes: number | null }>({ drivers: [], nearestEtaMinutes: null });
  const [names, setNames] = useState<Record<string, string | null>>({});
  const namesRef = useRef(names); namesRef.current = names;
  const remaining = useRef(20);
  const mounted = useRef(true);
  const touchedPickup = useRef(!!initial?.pins.pickup);
  const draftRef = useRef(draft); draftRef.current = draft;

  function commit(next: RideDraft) {
    draftRef.current = next;
    setDraft(next);
    onDraft(next);
  }
  function inside(point: Point) { return km(area.center, point) <= (area.radiusKm ?? 40); }

  function cleanAddr(raw?: string | null) {
    if (!raw) return '';
    return raw.replace(/^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}(?:,\s*|\s+)/i, '').trim() || raw;
  }

  function displayPlace(point?: Point, label?: string) {
    if (!point) return '';
    if (label && !isGeneric(label)) return cleanAddr(label);
    const key = pointKey(point);
    return names[key] ? cleanAddr(names[key]) : key in names ? t('selectedMap') : (label === 'Your location' ? 'Your location' : t('findingPlaceName'));
  }

  const [advance,setAdvance]=useState(false);
  function triggerQuoteIfReady(next: RideDraft, autoAdvance: boolean) {
    if (!autoAdvance) return;
    const p = next.pins.pickup;
    if (!p) return;
    if (next.tripMode === 'return') {
      if (next.stops.length > 0) {
        quote(p, p, next.stops, { ...next.labels, dropoffLabel: next.labels.returnStopLabel ? t('returnVia',{place:next.labels.returnStopLabel}).slice(0,200) : screenText('uiSameAsPickup') });
      }
    } else if (next.pins.dropoff) {
      quote(p, next.pins.dropoff, next.stops, next.labels);
    }
  }

  function place(point: Point, key: 'pickup' | 'dropoff' | 'stop', label?: string, pan = false, autoAdvance = false) {
    point = { latitude: point.latitude, longitude: point.longitude };
    if (isGeneric(label)) label = namesRef.current[pointKey(point)] ?? label;
    if (!inside(point)) { setError(t('outsideArea')); return; }
    const previous = draftRef.current;
    let next: RideDraft;
    if (key === 'stop') {
      const nextStops=addStop(previous,point);
      if(nextStops===previous.stops){setError(t('stopLimit'));return;}
      if(label&&!isGeneric(label)){
        namesRef.current={...namesRef.current,[pointKey(point)]:label};
        setNames(namesRef.current);
      }
      next = {
        ...previous,
        tripMode,
        stops: nextStops,
        pins: tripMode === 'return' && previous.pins.pickup ? { pickup: previous.pins.pickup, dropoff: previous.pins.pickup } : previous.pins,
        labels: { ...previous.labels, returnStopLabel: tripMode==='return'?label:undefined },
      };
    } else {
      if (key === 'pickup') touchedPickup.current = true;
      next = {
        ...previous,
        tripMode,
        pins: tripMode==='return'&&key==='pickup'&&previous.stops.length ? {pickup:point,dropoff:point} : { ...previous.pins, [key]: point },
        labels: { ...previous.labels, [key + 'Label']: label },
      };
      if (pan) setFocus(point);
      select(key === 'pickup' ? (tripMode === 'return' ? 'stop' : 'dropoff') : 'dropoff');
    }
    commit(next);
    setEditing(false); setQuery(''); setRemote([]); setSearchError(''); setError(''); Keyboard.dismiss();
    setAdvance(autoAdvance||!!(next.pins.dropoff&&key==='pickup'));
    if(key==='stop') select('dropoff');
  }

  useEffect(() => {
    mounted.current = true;
    const ctrl = new AbortController();
    request<{ enabled: boolean; saved: (Point & { label: string | null; addressLabel?: string | null })[]; recent: (Point & { label: string | null; addressLabel?: string | null })[] }>('places/' + area.id, undefined, ctrl.signal)
      .then(value => {
        if (ctrl.signal.aborted || !value.enabled) return;
        setSaved([...value.saved, ...value.recent].filter(p => inside(p)).map(p => ({
          ...p,
          label: p.label ?? cleanAddr(p.addressLabel) ?? screenText('uiSavedPlace'),
          subtitle: p.label && p.addressLabel ? cleanAddr(p.addressLabel) : undefined,
        })));
      }).catch(() => {});

    if (!initial?.pins.pickup) void (async () => {
      try {
        let permission = await Location.getForegroundPermissionsAsync();
        if (!permission.granted && permission.canAskAgain) permission = await Location.requestForegroundPermissionsAsync();
        if (!permission.granted || !mounted.current || touchedPickup.current) {
          if (mounted.current && !touchedPickup.current && !draftRef.current.pins.pickup) {
            setError(t('choosePickup'));select('pickup');
          }
          return;
        }
        setLocating(true);
        let fix = await Location.getLastKnownPositionAsync({ maxAge: 180000 });
        if (!fix?.coords || !inside(fix.coords)) {
          const live = await currentPosition().catch(() => null);
          if (live?.coords) fix = live;
        }
        if (fix && mounted.current && !touchedPickup.current && inside(fix.coords)) {
          const point = { latitude: fix.coords.latitude, longitude: fix.coords.longitude };
          setUserGps(point);
          commit({ ...draftRef.current, pins: { ...draftRef.current.pins, pickup: point }, labels: { ...draftRef.current.labels, pickupLabel: 'Your location' } });
          setFocus(point);
          select('dropoff');
        } else if (mounted.current && !touchedPickup.current && !draftRef.current.pins.pickup) {
          setError(t('choosePickup'));select('pickup');
        }
      } catch {
        if (mounted.current && !draftRef.current.pins.pickup) {
          setError(t('choosePickup'));select('pickup');
        }
      } finally { if (mounted.current) setLocating(false); }
    })();
    return () => { mounted.current = false; ctrl.abort(); };
  }, [area.id]);

  // Nearby vehicles around pickup
  const probePoint = pins.pickup ?? area.center;
  useEffect(() => {
    const ctrl = new AbortController();
    const load = () => request<{ drivers: (Point & { categoryCode: string; etaMinutes: number })[]; nearestEtaMinutes: number | null }>(`drivers/nearby?lat=${probePoint.latitude}&lng=${probePoint.longitude}`, undefined, ctrl.signal)
      .then(res => { if (!ctrl.signal.aborted) setNearby(res); }).catch(() => {});
    void load();
    const timer = setInterval(() => void load(), 18000);
    return () => { ctrl.abort(); clearInterval(timer); };
  }, [probePoint.latitude, probePoint.longitude]);

  // Auto reverse-geocode pickup/dropoff/stops
  const namingSignature = JSON.stringify([
    ...(pins.pickup&&isGeneric(labels.pickupLabel)?[pins.pickup]:[]),
    ...(pins.dropoff&&isGeneric(labels.dropoffLabel)?[pins.dropoff]:[]),
    ...stops.filter((_,index)=>tripMode!=='return'||index!==0||isGeneric(labels.returnStopLabel)),
  ].filter((point,index,list)=>list.findIndex(p=>pointKey(p)===pointKey(point))===index));
  useEffect(()=>{
    if(!advance||disabled||editing||!pins.pickup||!pins.dropoff)return;
    if((JSON.parse(namingSignature) as Point[]).some(p=>!(pointKey(p) in names)))return;
    setAdvance(false);
    const resolve=(point:Point,label?:string)=>isGeneric(label)?names[pointKey(point)]??undefined:label;
    triggerQuoteIfReady({...draft,labels:{
      pickupLabel:resolve(pins.pickup,labels.pickupLabel),
      dropoffLabel:resolve(pins.dropoff,labels.dropoffLabel),
      returnStopLabel:stops[0]?resolve(stops[0],labels.returnStopLabel):undefined,
    }},true);
  },[advance,disabled,editing,names,namingSignature,draft]);
  useEffect(() => {
    const pending = (JSON.parse(namingSignature) as Point[]).filter(point => !(pointKey(point) in namesRef.current));
    if (!pending.length) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      for (const point of pending) {
        if (controller.signal.aborted) break;
        let label: string | null = null;
        try { label = (await request<{ label: string | null }>('map-pin-address', { routeId: area.id, ...point }, controller.signal)).label; } catch {}
        if (controller.signal.aborted) break;
        const key = pointKey(point);
        namesRef.current = { ...namesRef.current, [key]: label };
        setNames({ ...namesRef.current });
        const cur = draftRef.current;
        const nextLabels = { ...cur.labels };
        if (label && cur.pins.pickup && pointKey(cur.pins.pickup) === key && isGeneric(nextLabels.pickupLabel)) nextLabels.pickupLabel = cleanAddr(label);
        if (label && cur.pins.dropoff && pointKey(cur.pins.dropoff) === key && isGeneric(nextLabels.dropoffLabel)) nextLabels.dropoffLabel = cleanAddr(label);
        if (nextLabels.pickupLabel !== cur.labels.pickupLabel || nextLabels.dropoffLabel !== cur.labels.dropoffLabel) {
          commit({ ...cur, labels: nextLabels });
        }
      }
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [namingSignature, area.id]);

  // Remote semantic search
  useEffect(() => {
    setRemote([]); setSearchError(''); setSearching(false);
    const text = query.trim();
    if (!editing || disabled || text.length < 2 || parsePastedLocation(text)) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      if (remaining.current <= 0) { setSearchError(screenText('uiSearchLimitReachedPickASavedPlace')); return; }
      remaining.current--; setSearching(true);
      try {
        const results = await request<Suggestion[]>('map-address', { address: text, routeId: area.id }, controller.signal);
        if (!controller.signal.aborted) setRemote(results);
      } catch (e) {
        if (!controller.signal.aborted) setSearchError(e instanceof Error ? e.message : screenText('uiSearchUnavailable'));
      } finally { if (!controller.signal.aborted) setSearching(false); }
    }, 320);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, editing, disabled, area.id]);

  const [road, setRoad] = useState<{ signature: string; encodedPolyline: string }>();
  const signature = JSON.stringify({ routeId: area.id, pickup: pins.pickup, dropoff: pins.dropoff, stops });
  useEffect(() => {
    if (!googleMapsEnabled || !pins.pickup || !pins.dropoff || editing || advance) return;
    if (road?.signature === signature) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const result = await request<{ encodedPolyline: string }>('map-preview', JSON.parse(signature), controller.signal);
        if (!controller.signal.aborted) setRoad({ signature, encodedPolyline: result.encodedPolyline });
      } catch {}
    }, 500);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [signature, editing]);
  const roadPath = road?.signature === signature ? decodeRoute(road.encodedPolyline) : undefined;

  async function locate(target: 'pickup' | 'dropoff' = 'pickup') {
    setLocating(true); setError(''); touchedPickup.current = true;
    try {
      const access = await Location.requestForegroundPermissionsAsync();
      if (!access.granted) { setError(t('gpsError')); return; }
      const fix = await currentPosition();
      if (mounted.current) {
        const pt = { latitude: fix.coords.latitude, longitude: fix.coords.longitude };
        setUserGps(pt);
        place(pt, target, 'Your location', true, false);
      }
    } catch { if (mounted.current) setError(t('gpsError')); }
    finally { if (mounted.current) setLocating(false); }
  }

  async function savePickupAddress() {
    if (!pins.pickup || saveAlias.trim().length < 2) return;
    setSaveBusy(true);
    try {
      const fullLabel = [saveAlias.trim(), saveLine1.trim(), saveLine2.trim()].filter(Boolean).join(' · ');
      await request('places/' + area.id, { action: 'save', latitude: pins.pickup.latitude, longitude: pins.pickup.longitude, label: fullLabel.slice(0, 60) });
      setSaved(prev => [{ ...pins.pickup!, label: saveAlias.trim(), subtitle: saveLine1.trim() || displayPlace(pins.pickup, labels.pickupLabel) }, ...prev]);
      setSavedModalOpen(false);
      setSaveAlias(''); setSaveLine1(''); setSaveLine2('');
    } catch (e) {
      setError(e instanceof Error ? e.message : screenText('uiCouldNotSaveAddress'));
    } finally { setSaveBusy(false); }
  }

  function switchTripMode(nextMode: 'one_way' | 'return') {
    if(nextMode===tripMode)return;
    setAdvance(false);
    select(!draftRef.current.pins.pickup?'pickup':nextMode==='return'?'stop':'dropoff');
    setTripMode(nextMode);
    const cur = draftRef.current;
    commit({tripMode:nextMode,pins:{pickup:cur.pins.pickup},labels:{pickupLabel:cur.labels.pickupLabel},stops:[]});
  }

  const pastedMatch = parsePastedLocation(query);
  const local = saved.filter(p => fuzzyLocalMatch(p.label + ' ' + (p.subtitle ?? ''), query)).slice(0, 5);
  const suggestions = [...remote, ...local.filter(s => !remote.some(r => km(r, s) < 0.035))].slice(0, 8);
  const pickupText = pins.pickup ? displayPlace(pins.pickup, labels.pickupLabel) : 'Your location';
  function swap(){
    const next=swapRoute(draftRef.current);
    if(next===draftRef.current||disabled||locating||advance)return;
    touchedPickup.current=true;
    commit(next);
    select('dropoff');setFocus(next.pins.pickup);
    setEditing(false);setQuery('');setRemote([]);setSearchError('');setError('');Keyboard.dismiss();
  }
  const swapButton=tripMode==='one_way'&&pins.pickup&&pins.dropoff&&(
    <Pressable accessibilityRole="button" accessibilityLabel={t('swapRoute')} disabled={disabled||locating||advance}
      onPress={swap} style={({pressed})=>({width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center',backgroundColor:pressed?'#D3EDE2':'#EDF6F1'})}>
      <Icon name="swap" size={18} color="#0B3F36"/>
    </Pressable>
  );
  const bottomSheetHeight = (tripMode==='one_way'?stops.length*44:0)+(pins.dropoff?52:0)+ (tripMode === 'return' ? 196 : 152) + (saved.length > 0 ? 74 : 0);

  return <View style={{ position: 'relative', height: fullMapHeight, backgroundColor: '#FBF9F4' }}>
    {/* TRUE FULL-BLEED EDGE-TO-EDGE GOOGLE MAP */}
    <GoogleMap
      fullBleed
      center={pins.pickup ?? area.center}
      pickup={pins.pickup}
      dropoff={pins.dropoff}
      userLocation={userGps}
      stops={stops}
      route={roadPath}
      nearbyDrivers={nearby.drivers}
      categoryCode={selectedCategory}
      focus={focus}
      fitRoute={!!(pins.pickup && pins.dropoff)}
      height={fullMapHeight}
      mapType={mapType}
      onToggleMapType={onToggleMapType}
      mapToggleBottom={bottomSheetHeight + 70}
      showCenterPin={!pins.dropoff}
      centerPinTone="teal"
      centerPinLabel={locating?t('locating'):t('meetDriverHere')}
      onCenterChange={pt => {
        if(disabled||advance||!inside(pt))return;
        select(tripMode==='return'?'stop':'dropoff');
        touchedPickup.current = true;
        commit({ ...draftRef.current, pins: { ...draftRef.current.pins, pickup: pt }, labels: { ...draftRef.current.labels, pickupLabel: 'Location fetched' } });
      }}
      choose={pt => { if (!disabled && !locating) place(pt, !pins.pickup||active==='pickup'?'pickup':tripMode==='return'?'stop':active, undefined, false, !!pins.pickup&&active!=='pickup'); }}
    />

    {/* Top-left floating circular white Brand / Back button */}
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={onBackPress ? t('back') : 'Yamu'}
      onPress={onBackPress ?? (() => void locate('pickup'))}
      style={({ pressed }) => ({
        position: 'absolute', top: 14, left: 14, width: 44, height: 44, borderRadius: 22,
        backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(11,63,54,0.12)',
        alignItems: 'center', justifyContent: 'center',
        shadowColor: '#0B3F36', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.18, shadowRadius: 8, elevation: 5,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      {onBackPress ? (
        <View style={{ transform: [{ rotate: '180deg' }] }}><Icon name="arrow" size={20} color="#0B3F36" /></View>
      ) : (
        <BrandEmblem size={26} />
      )}
    </Pressable>

    {/* Top-right floating circular white Ongoing Trips button (Yamu Coral & Amber) */}
    {onOpenOngoing && <Pressable accessibilityRole="button" accessibilityLabel={screenText('uiOngoingTrips')} onPress={onOpenOngoing}
      style={({ pressed }) => ({
        position: 'absolute', top: 14, right: 14, width: 44, height: 44, borderRadius: 22,
        backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(11,63,54,0.12)',
        alignItems: 'center', justifyContent: 'center',
        shadowColor: '#0B3F36', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.18, shadowRadius: 8, elevation: 5,
        opacity: pressed ? 0.8 : 1,
      })}>
      <OngoingRiderIcon />
      {ongoingCount > 0 && <View style={{ position: 'absolute', top: 6, right: 6, width: 10, height: 10, borderRadius: 5, backgroundColor: '#FF6B4A', borderWidth: 1.5, borderColor: '#FFFFFF' }} />}
    </Pressable>}

    {/* BOTTOM FLOATING OVERLAY: Later + GPS Target + Clean White One-Way/Return Card + Saved Places */}
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 12, gap: 10 }}>
      {/* Floating row directly above card: Later pill (left) | Circular GPS target (right) */}
      <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14 }}>
        {onLaterPress ? (
          <Pressable accessibilityRole="button" accessibilityLabel={screenText('uiScheduleLater')} onPress={onLaterPress}
            style={({ pressed }) => ({
              flexDirection: 'row', alignItems: 'center', gap: 7,
              paddingHorizontal: 15, paddingVertical: 10, borderRadius: 999, backgroundColor: '#FFFFFF',
              borderWidth: 1, borderColor: 'rgba(11,63,54,0.12)',
              shadowColor: '#0B3F36', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.16, shadowRadius: 8, elevation: 5,
              opacity: pressed ? 0.8 : 1,
            })}>
            <Icon name="clock" size={16} color="#0B3F36" />
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13.5, color: '#0B3F36' }}>{screenText('uiLater')}</Text>
          </Pressable>
        ) : <View />}

        <Pressable accessibilityRole="button" accessibilityLabel={t('useLocation')} disabled={disabled || locating} onPress={() => void locate('pickup')}
          style={({ pressed }) => ({
            width: 44, height: 44, borderRadius: 22,
            backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(11,63,54,0.12)',
            alignItems: 'center', justifyContent: 'center',
            shadowColor: '#0B3F36', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.18, shadowRadius: 8, elevation: 5,
            opacity: pressed || locating ? 0.7 : 1,
          })}>
          <Icon name="compass" size={20} color="#0B3F36" />
        </Pressable>
      </View>

      {/* CRISP WHITE FLOATING ONE-WAY / RETURN TRIP CARD (Yamu Ceylon Heritage accents) */}
      <View style={{
        marginHorizontal: 14,
        borderRadius: 18,
        backgroundColor: '#FFFFFF',
        overflow: 'hidden',
        shadowColor: '#0B3F36',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.15,
        shadowRadius: 16,
        elevation: 8,
        borderWidth: 1,
        borderColor: 'rgba(11,63,54,0.12)',
      }}>
        {/* Segmented Header: One way | Return trip* */}
        <View style={{ flexDirection: 'row', backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderColor: '#E4DEC9' }}>
          {([['one_way', screenText('uiOneWay')], ['return', screenText('uiReturnTrip')]] as const).map(([m, lbl]) => {
            const sel = tripMode === m;
            return <Pressable key={m} accessibilityRole="tab" accessibilityState={{ selected: sel }} onPress={() => switchTripMode(m)}
              style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingVertical: 12, backgroundColor: sel ? '#F3EFE4' : '#FFFFFF' }}>
              <View style={{ width: 17, height: 17, borderRadius: 9, borderWidth: 1.5, borderColor: sel ? '#0B3F36' : '#C9BFA8', backgroundColor: sel ? '#0B3F36' : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                {sel && <Icon name="check" size={10} color="#FFB82E" />}
              </View>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13.5, color: sel ? '#0B3F36' : '#546E68' }}>{lbl}</Text>
            </Pressable>;
          })}
        </View>

        {/* PICKUP / STOP / DROP rows with subtle vertical dotted connector */}
        <View style={{ position: 'relative' }}>
          <View pointerEvents="none" style={{ position: 'absolute', left: 38, top: 34, bottom: 34, justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ width: 2.5, height: 2.5, borderRadius: 2, backgroundColor: '#C9BFA8' }} />
            <View style={{ width: 2.5, height: 2.5, borderRadius: 2, backgroundColor: '#C9BFA8' }} />
            <View style={{ width: 2.5, height: 2.5, borderRadius: 2, backgroundColor: '#C9BFA8' }} />
          </View>

          {/* PICKUP Row + Heart Save */}
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, paddingVertical: 12, gap: 10, borderBottomWidth: 1, borderColor: '#F3EFE4' }}>
            <Text style={{ width: 58, fontSize: 11, fontFamily: 'PlusJakartaSans_700Bold', color: '#0B3F36', letterSpacing: 0.4 }}>{t('uiPickupShort')}</Text>
            <Pressable accessibilityRole="button" style={{ flex: 1 }} onPress={() => { select('pickup'); setEditing(true); setQuery(''); }}>
              <Text numberOfLines={1} style={{ fontSize: 15, fontFamily: 'PlusJakartaSans_700Bold', color: '#102A26' }}>{pickupText}</Text>
            </Pressable>
            {swapButton}
            <Pressable accessibilityRole="button" accessibilityLabel={screenText('uiSavePickupAddress')} onPress={() => { setSaveLine1(pickupText); setSavedModalOpen(true); }}
              style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 18, color: '#0B3F36' }}>♡</Text>
            </Pressable>
          </View>

          {tripMode==='one_way'&&stops.map((stop,index)=><View key={pointKey(stop)+index}
            style={{flexDirection:'row',alignItems:'center',paddingHorizontal:15,gap:10,borderBottomWidth:1,borderColor:'#F3EFE4'}}>
            <Text style={{width:58,fontSize:11,color:'#92400E',fontFamily:'PlusJakartaSans_700Bold'}}>{t('uiStop')} {index+1}</Text>
            <Text numberOfLines={1} style={[styles.body,{flex:1}]}>{displayPlace(stop)}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t('pRemove')+' '+t('uiStop')+' '+(index+1)}
              disabled={disabled||advance} style={{width:44,height:44,alignItems:'center',justifyContent:'center'}}
              onPress={()=>{const cur=draftRef.current;commit({...cur,stops:cur.stops.filter((_,i)=>i!==index)});setError('');select('dropoff');}}>
              <Icon name="close" color="#0B3F36" size={16}/>
            </Pressable>
          </View>)}
          {/* RETURN STOP Row */}
          {tripMode === 'return' && <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, paddingVertical: 12, gap: 10, borderBottomWidth: 1, borderColor: '#F3EFE4' }}>
            <Text style={{ width: 58, fontSize: 11, fontFamily: 'PlusJakartaSans_700Bold', color: '#D97706', letterSpacing: 0.4 }}>{screenText('uiStop')}</Text>
            <Pressable accessibilityRole="button" style={{ flex: 1 }} onPress={() => { select('stop'); setEditing(true); setQuery(''); }}>
              <Text numberOfLines={1} style={{ fontSize: 15, fontFamily: stops.length ? 'PlusJakartaSans_700Bold' : 'PlusJakartaSans_400Regular', color: stops.length ? '#102A26' : '#7C948E' }}>
                {labels.returnStopLabel ?? (stops.length ? displayPlace(stops[0]) : screenText('uiWhereAreYouGoing'))}
              </Text>
            </Pressable>
          </View>}

          {/* DROP Row + Plus Stop */}
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, paddingVertical: 12, gap: 10 }}>
            <Text style={{ width: 58, fontSize: 11, fontFamily: 'PlusJakartaSans_700Bold', color: '#FF6B4A', letterSpacing: 0.4 }}>{screenText('uiDrop')}</Text>
            <Pressable accessibilityRole="button" style={{ flex: 1 }} onPress={() => { select(tripMode === 'return' ? 'stop' : 'dropoff'); setEditing(true); setQuery(''); }}>
              <Text numberOfLines={1} style={{ fontSize: 15, fontFamily: pins.dropoff ? 'PlusJakartaSans_700Bold' : 'PlusJakartaSans_400Regular', color: tripMode === 'return' ? '#546E68' : pins.dropoff ? '#102A26' : '#7C948E' }}>
                {tripMode === 'return' ? screenText('uiSameAsPickup') : pins.dropoff ? displayPlace(pins.dropoff, labels.dropoffLabel) : screenText('uiWhereAreYouGoing')}
              </Text>
            </Pressable>
            {tripMode === 'one_way' && stops.length<3 && <Pressable accessibilityRole="button" accessibilityLabel={t('uiAddStop')} onPress={() => { select('stop'); setEditing(true); setQuery(''); }}
              style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="plus" size={18} color="#0B3F36" />
            </Pressable>}
          </View>
        </View>
      </View>

      {pins.pickup&&pins.dropoff&&<View style={{marginHorizontal:14}}>
        <Pressable accessibilityRole="button" disabled={advance||disabled||locating} onPress={()=>setAdvance(true)}
          style={({pressed})=>({minHeight:48,borderRadius:24,backgroundColor:'#0B3F36',alignItems:'center',justifyContent:'center',opacity:pressed||advance?0.75:1})}>
          <Text style={{fontFamily:'PlusJakartaSans_700Bold',color:'#FFFFFF'}}>{t('continue')}</Text>
        </Pressable>
      </View>}
      {/* HORIZONTAL SAVED & RECENT PLACES CHIPS */}
      {saved.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 14, paddingBottom: 2 }}>
        {saved.slice(0, 6).map((item, idx) => <Pressable key={item.label + idx} accessibilityRole="button"
          onPress={() => place(item, tripMode === 'return' ? 'stop' : 'dropoff', item.label, true, true)}
          style={({ pressed }) => ({
            width: 192, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10,
            borderRadius: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(11,63,54,0.10)',
            shadowColor: '#0B3F36', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.12, shadowRadius: 8, elevation: 4,
            opacity: pressed ? 0.8 : 1,
          })}>
          <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: '#FFF4D6', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={item.label.toLowerCase().includes('home') ? 'home' : item.label.toLowerCase().includes('work') ? 'briefcase' : 'mapPin'} size={15} color="#0B3F36" />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13.5, color: '#102A26' }}>{item.label}</Text>
            <Text numberOfLines={1} style={{ fontSize: 11.5, color: '#546E68' }}>{item.subtitle ?? screenText('uiSavedPlace')}</Text>
          </View>
        </Pressable>)}
      </ScrollView>}

      {!!error && <View style={{ marginHorizontal: 14, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA' }}>
        <Text accessibilityRole="alert" style={[styles.error, { fontSize: 12.5 }]}>{error}</Text>
      </View>}
    </View>

    {/* DESTINATION SEARCH MODAL (Semantic + Paste Links / Coordinates / Plus Codes + Book For Friend + Skip) */}
    {editing && <Modal transparent animationType="none" onRequestClose={() => { setEditing(false); setQuery(''); Keyboard.dismiss(); }}>
      <StatusBar barStyle="dark-content" backgroundColor="#FBF9F4" />
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: '#FBF9F4' }}>
        {/* Top Bar: Back | Book For Friend Pill | Skip */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderColor: '#E4DEC9' }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('back')} onPress={() => { setEditing(false); setQuery(''); Keyboard.dismiss(); }}
            style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ transform: [{ rotate: '180deg' }] }}><Icon name="arrow" size={20} color="#0B3F36" /></View>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => {
            const next = !friendOpen;
            setFriendOpen(next);
            if (!next) onGuestNameChange?.(undefined);
            else if (guestName === undefined) onGuestNameChange?.('');
          }} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 999, backgroundColor: friendOpen ? '#145C4F' : '#0B3F36' }}>
            <Icon name="user" size={15} color="#FFB82E" />
            <Text style={{ color: '#FFFFFF', fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13 }}>{friendOpen ? screenText('uiBookingForFriend') : screenText('uiBookForFriend')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => { setEditing(false); setQuery(''); Keyboard.dismiss(); }} style={{ paddingHorizontal: 8, paddingVertical: 6 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: '#546E68' }}>{screenText('uiSkip')}</Text>
          </Pressable>
        </View>

        {/* Book For Friend inline input */}
        {friendOpen && <View style={{ paddingHorizontal: 16, paddingVertical: 10, backgroundColor: '#E6F4EE', borderBottomWidth: 1, borderColor: '#A7DFC6', gap: 6 }}>
          <Text style={{ fontSize: 12, fontFamily: 'PlusJakartaSans_700Bold', color: '#0B3F36' }}>{screenText('uiFriendPassengerName')}</Text>
          <TextInput style={[styles.input, { minHeight: 44 }]} placeholder={screenText('uiEnterFriendSFullName')} placeholderTextColor="#7C948E"
            value={guestName ?? ''} onChangeText={v => onGuestNameChange?.(v)} maxLength={60} />
        </View>}

        {/* One way | Return trip* */}
        <View style={{ flexDirection: 'row', backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderColor: '#E4DEC9' }}>
          {([['one_way', screenText('uiOneWay')], ['return', screenText('uiReturnTrip')]] as const).map(([m, lbl]) => {
            const sel = tripMode === m;
            return <Pressable key={m} onPress={() => switchTripMode(m)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 11, backgroundColor: sel ? '#F3EFE4' : '#FFFFFF' }}>
              <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: sel ? '#0B3F36' : '#C9BFA8', backgroundColor: sel ? '#0B3F36' : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                {sel && <Icon name="check" size={9} color="#FFB82E" />}
              </View>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13, color: sel ? '#0B3F36' : '#546E68' }}>{lbl}</Text>
            </Pressable>;
          })}
        </View>

        {/* PICKUP & DROP Input Rows */}
        <View style={{ paddingHorizontal: 16, paddingVertical: 10, gap: 8, borderBottomWidth: 1, borderColor: '#E4DEC9', backgroundColor: '#FFFFFF' }}>
          <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
            <Text style={{width:54,fontSize:11,color:'#0B3F36',fontFamily:'PlusJakartaSans_700Bold'}}>{active==='pickup'?t('uiDrop'):t('uiPickupShort')}</Text>
            <Pressable accessibilityRole="button" style={{flex:1}} onPress={()=>{select(active==='pickup'?(tripMode==='return'?'stop':'dropoff'):'pickup');setQuery('');}}>
              <Text numberOfLines={1} style={styles.body}>{active==='pickup'?(tripMode==='return'?t('uiSameAsPickup'):pins.dropoff?displayPlace(pins.dropoff,labels.dropoffLabel):t('chooseDestination')):pickupText}</Text>
            </Pressable>
            {swapButton}
            <Pressable accessibilityRole="button" accessibilityLabel={t('choosePickup')} onPress={()=>void locate('pickup')} style={{padding:10}}><Icon name="compass" size={17} color="#0B3F36"/></Pressable>
          </View>
          <View style={{ height: 1, backgroundColor: '#F3EFE4' }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Text style={{ width: 54, fontSize: 11, fontFamily: 'PlusJakartaSans_700Bold', color: active === 'stop' ? '#D97706' : '#FF6B4A' }}>{active==='pickup'?t('uiPickupShort'):active==='stop'?t('uiStop'):t('uiDrop')}</Text>
            <TextInput
              autoFocus
              value={query}
              onChangeText={setQuery}
              placeholder={active==='pickup'?t('choosePickup'):active==='stop'?t('uiAddStop'):screenText('uiWhereAreYouGoingOrPasteLink')}
              placeholderTextColor="#7C948E"
              maxLength={200}
              style={{ flex: 1, fontSize: 15, fontFamily: 'PlusJakartaSans_500Medium', color: '#102A26', paddingVertical: 6 }}
            />
            {!!query && <Pressable onPress={() => setQuery('')} style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: '#0B3F36', alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={12} color="#FFFFFF" /></Pressable>}
          </View>
        </View>

        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 10 }}>
            {/* Dismissible Paste Links / Coordinates / Plus Code Tip Card */}
            {showPasteTip && !query && <View style={{ padding: 18, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E4DEC9', shadowColor: '#0B3F36', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.08, shadowRadius: 16, elevation: 4, gap: 10 }}>
              <View style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, borderWidth: 1.2, borderColor: '#0B3F36', backgroundColor: '#FBF9F4' }}>
                <Text style={{ fontSize: 11, fontFamily: 'PlusJakartaSans_700Bold', color: '#FF6B4A' }}>{screenText('uiDrop')}</Text>
                <Text style={{ fontSize: 12, fontFamily: 'JetBrainsMono_700Bold', color: '#546E68' }}>{'6JRXWVG6+RF'}</Text>
              </View>
              <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 16, color: '#0B3F36' }}>{screenText('uiNowYouCanPasteLocationLinks')}</Text>
              <Text style={{ fontSize: 13, color: '#546E68', lineHeight: 19 }}>{screenText('copyPasteMap')}</Text>
              <Pressable onPress={() => setShowPasteTip(false)} style={{ alignSelf: 'flex-start', paddingHorizontal: 18, paddingVertical: 8, borderRadius: 10, backgroundColor: '#FFB82E', marginTop: 2 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13, color: '#0B3F36' }}>{screenText('uiGotIt')}</Text>
              </Pressable>
            </View>}

            {/* Pasted URL / LatLng / Plus Code Instant Match */}
            {pastedMatch && <Pressable onPress={() => place(pastedMatch, active, pastedMatch.label, true, active !== 'pickup')}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 13, borderRadius: 14, backgroundColor: '#E6F4EE', borderWidth: 1.2, borderColor: '#0E9F6E' }}>
              <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: '#0B3F36', alignItems: 'center', justifyContent: 'center' }}><Icon name="mapPin" size={18} color="#FFB82E" /></View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: '#0B3F36' }}>{screenText('copyChooseMap')} {pastedMatch.kind}</Text>
                <Text style={{ fontSize: 12, color: '#145C4F' }}>{pastedMatch.label}</Text>
              </View>
              <Icon name="navigation" size={18} color="#0B3F36" />
            </Pressable>}

            {/* Quick Rows: Set Location on Map + Semantic Intent Chips */}
            <Pressable onPress={() => { setEditing(false); setQuery(''); Keyboard.dismiss(); }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 4, borderBottomWidth: 1, borderColor: '#E4DEC9' }}>
              <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: '#F3EFE4', alignItems: 'center', justifyContent: 'center' }}><Icon name="mapPin" size={17} color="#0B3F36" /></View>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14.5, color: '#0B3F36', flex: 1 }}>{screenText('uiSetLocationOnMap')}</Text>
              <Icon name="arrow" size={16} color="#546E68" />
            </Pressable>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, paddingVertical: 2 }}>
              {INTENT_CHIPS.map(chip => <Pressable key={chip.label} onPress={() => setQuery(chip.query)}
                style={{ paddingHorizontal: 13, paddingVertical: 7, borderRadius: 999, backgroundColor: query.toLowerCase() === chip.query ? '#0B3F36' : '#F3EFE4', borderWidth: 1, borderColor: query.toLowerCase() === chip.query ? '#0B3F36' : '#E4DEC9' }}>
                <Text style={{ fontSize: 12, fontFamily: 'PlusJakartaSans_700Bold', color: query.toLowerCase() === chip.query ? '#FFFFFF' : '#0B3F36' }}>{chip.label}</Text>
              </Pressable>)}
            </ScrollView>

            {/* Suggestions List */}
            {suggestions.map((p, i) => <Pressable key={p.label + i} onPress={() => place(p, active, p.label, true, active !== 'pickup')}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 4, borderBottomWidth: 1, borderColor: '#E4DEC9', opacity: pressed ? 0.65 : 1 })}>
              <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: '#F3EFE4', alignItems: 'center', justifyContent: 'center' }}><Icon name="mapPin" size={16} color="#0B3F36" /></View>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14.5, color: '#102A26' }}>{p.label}</Text>
                {(p.subtitle || p.category || p.distanceKm != null) && <Text numberOfLines={1} style={{ fontSize: 12, color: '#546E68' }}>{[p.subtitle, p.category, p.distanceKm != null ? `${p.distanceKm} km` : null].filter(Boolean).join(' · ')}</Text>}
              </View>
            </Pressable>)}

            {searching && <Text style={[styles.muted, { textAlign: 'center', paddingVertical: 8 }]}>{screenText('uiSearchingNearbySriLankaPlaces')}</Text>}
            {!!searchError && <Text style={styles.error}>{searchError}</Text>}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>}

    {/* ADD TO SAVED ADDRESSES MODAL */}
    {savedModalOpen && <Modal transparent animationType="none" onRequestClose={() => setSavedModalOpen(false)}>
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: '#FBF9F4' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderColor: '#E4DEC9' }}>
          <Pressable onPress={() => setSavedModalOpen(false)} style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ transform: [{ rotate: '180deg' }] }}><Icon name="arrow" size={20} color="#0B3F36" /></View>
          </Pressable>
          <Text style={[styles.heading, { fontSize: 18 }]}>{screenText('uiAddToSavedAddresses')}</Text>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
          {pins.pickup && <GoogleMap center={pins.pickup} pickup={pins.pickup} height={155} mapType={mapType} showCenterPin centerPinTone="dark" centerPinLabel={screenText('positionChosen')} />}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 13, borderRadius: 12, borderWidth: 1, borderColor: '#D5CCB6', backgroundColor: '#FFFFFF' }}>
            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: '#FFF4D6', alignItems: 'center', justifyContent: 'center' }}><Icon name="mapPin" size={15} color="#0B3F36" /></View>
            <Text numberOfLines={1} style={{ flex: 1, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 14, color: '#102A26' }}>{pickupText}</Text>
          </View>
          <View style={{ gap: 8 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: '#0B3F36' }}>{screenText('uiSaveAddressAs')}</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {['Home', 'Work', 'Gym'].map(preset => <Pressable key={preset} onPress={() => setSaveAlias(preset)}
                style={{ paddingHorizontal: 13, paddingVertical: 7, borderRadius: 999, backgroundColor: saveAlias === preset ? '#0B3F36' : '#F3EFE4', borderWidth: 1, borderColor: saveAlias === preset ? '#0B3F36' : '#E4DEC9' }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: saveAlias === preset ? '#FFFFFF' : '#0B3F36' }}>{preset}</Text>
              </Pressable>)}
            </View>
            <TextInput style={{ minHeight: 48, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#D5CCB6', paddingHorizontal: 14, fontSize: 15, color: '#102A26' }} placeholder={screenText('uiEgHomeWork')} placeholderTextColor="#7C948E" value={saveAlias} onChangeText={setSaveAlias} maxLength={30} />
          </View>
          <View style={{ gap: 6 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: '#0B3F36' }}>{screenText('uiAddressLine1')}</Text>
            <TextInput style={{ minHeight: 48, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#D5CCB6', paddingHorizontal: 14, fontSize: 15, color: '#102A26' }} placeholder={screenText('uiEnterAddress')} placeholderTextColor="#7C948E" value={saveLine1} onChangeText={setSaveLine1} maxLength={80} />
          </View>
          <View style={{ gap: 6 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: '#0B3F36' }}>{screenText('uiAddressLine2')}</Text>
            <TextInput style={{ minHeight: 48, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#D5CCB6', paddingHorizontal: 14, fontSize: 15, color: '#102A26' }} placeholder={screenText('uiApartmentLandmarkOptional')} placeholderTextColor="#7C948E" value={saveLine2} onChangeText={setSaveLine2} maxLength={80} />
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={saveBusy || saveAlias.trim().length < 2}
            onPress={() => void savePickupAddress()}
            style={({ pressed }) => ({
              minHeight: 52,
              borderRadius: 999,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: saveAlias.trim().length >= 2 && !saveBusy ? '#FFB82E' : '#F5E2B3',
              opacity: pressed ? 0.85 : 1,
              marginTop: 6,
            })}
          >
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 15, color: saveAlias.trim().length >= 2 && !saveBusy ? '#0B3F36' : '#8A7C58' }}>
              {saveBusy ? t('uiSaving') : screenText('uiSave')}
            </Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </Modal>}
  </View>;
}

export function DriverMap({ point }: { point: Point }) {
  return googleMapsEnabled ? <GoogleMap center={point} driver={point} follow /> : null;
}
