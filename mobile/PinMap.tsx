import { localized as screenText } from './Language';
import { palette } from './HeritageAssets';
import { useLanguage } from './Language';
import { Icon, Reveal, type IconName } from './Design';
import { GoogleMap, googleMapsEnabled, decodeRoute } from './GoogleMap';
import { request } from './client';
import { useEffect, useRef, useState } from 'react';
import {
  Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable,
  ScrollView, StatusBar, Text, TextInput, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import { currentPosition } from './position';
import { Button, styles } from './Ui';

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
  quote: (pickup: Point, dropoff: Point, stops: Point[], labels: RideDraft['labels']) => void;
}) {
  const { t } = useLanguage();
  const { height } = useWindowDimensions();
  const mapHeight = Math.min(480, Math.max(300, Math.round(height * 0.50)));

  const [tripMode, setTripMode] = useState<'one_way' | 'return'>(initial?.tripMode ?? 'one_way');
  const [active, select] = useState<'pickup' | 'dropoff' | 'stop'>(initial?.pins.pickup ? 'dropoff' : 'pickup');
  const [draft, setDraft] = useState<RideDraft>(initial ?? emptyDraft);
  const { pins, stops, labels } = draft;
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
    return names[key] ? cleanAddr(names[key]) : 'Your location';
  }

  function triggerQuoteIfReady(next: RideDraft, autoAdvance: boolean) {
    if (!autoAdvance) return;
    const p = next.pins.pickup;
    if (!p) return;
    if (next.tripMode === 'return') {
      if (next.stops.length > 0) {
        quote(p, p, next.stops, { ...next.labels, dropoffLabel: next.labels.returnStopLabel ? `Return via ${next.labels.returnStopLabel}` : 'Same as pickup' });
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
      const nextStops = tripMode === 'return' ? [point] : [...previous.stops.slice(0, 2), point];
      next = {
        ...previous,
        tripMode,
        stops: nextStops,
        pins: tripMode === 'return' && previous.pins.pickup ? { pickup: previous.pins.pickup, dropoff: previous.pins.pickup } : previous.pins,
        labels: { ...previous.labels, returnStopLabel: label ?? previous.labels.returnStopLabel },
      };
    } else {
      if (key === 'pickup') touchedPickup.current = true;
      next = {
        ...previous,
        tripMode,
        pins: { ...previous.pins, [key]: point },
        labels: { ...previous.labels, [key + 'Label']: label },
      };
      if (pan) setFocus(point);
      select(key === 'pickup' ? (tripMode === 'return' ? 'stop' : 'dropoff') : 'dropoff');
    }
    commit(next);
    setEditing(false); setQuery(''); setRemote([]); setSearchError(''); setError(''); Keyboard.dismiss();
    triggerQuoteIfReady(next, autoAdvance);
  }

  useEffect(() => {
    mounted.current = true;
    const ctrl = new AbortController();
    request<{ enabled: boolean; saved: (Point & { label: string | null; addressLabel?: string | null })[]; recent: (Point & { label: string | null; addressLabel?: string | null })[] }>('places/' + area.id, undefined, ctrl.signal)
      .then(value => {
        if (ctrl.signal.aborted || !value.enabled) return;
        setSaved([...value.saved, ...value.recent].filter(p => inside(p)).map(p => ({
          ...p,
          label: p.label ?? cleanAddr(p.addressLabel) ?? 'Saved place',
          subtitle: p.label && p.addressLabel ? cleanAddr(p.addressLabel) : undefined,
        })));
      }).catch(() => {});

    if (!initial?.pins.pickup) void (async () => {
      try {
        let permission = await Location.getForegroundPermissionsAsync();
        if (!permission.granted && permission.canAskAgain) permission = await Location.requestForegroundPermissionsAsync();
        if (!permission.granted || !mounted.current || touchedPickup.current) {
          // Fallback to area center so pickup is always ready immediately
          if (mounted.current && !touchedPickup.current && !draftRef.current.pins.pickup) {
            commit({ ...draftRef.current, pins: { ...draftRef.current.pins, pickup: area.center }, labels: { ...draftRef.current.labels, pickupLabel: 'Your location' } });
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
          commit({ ...draftRef.current, pins: { ...draftRef.current.pins, pickup: point }, labels: { ...draftRef.current.labels, pickupLabel: 'Your location' } });
          setFocus(point);
          select('dropoff');
        } else if (mounted.current && !touchedPickup.current && !draftRef.current.pins.pickup) {
          commit({ ...draftRef.current, pins: { ...draftRef.current.pins, pickup: area.center }, labels: { ...draftRef.current.labels, pickupLabel: 'Your location' } });
        }
      } catch {
        if (mounted.current && !draftRef.current.pins.pickup) {
          commit({ ...draftRef.current, pins: { ...draftRef.current.pins, pickup: area.center }, labels: { ...draftRef.current.labels, pickupLabel: 'Your location' } });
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
  const namingSignature = JSON.stringify([pins.pickup, pins.dropoff, ...stops].filter(Boolean));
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
      if (remaining.current <= 0) { setSearchError('Search limit reached. Pick a saved place or map pin.'); return; }
      remaining.current--; setSearching(true);
      try {
        const results = await request<Suggestion[]>('map-address', { address: text, routeId: area.id }, controller.signal);
        if (!controller.signal.aborted) setRemote(results);
      } catch (e) {
        if (!controller.signal.aborted) setSearchError(e instanceof Error ? e.message : 'Search unavailable.');
      } finally { if (!controller.signal.aborted) setSearching(false); }
    }, 320);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, editing, disabled, area.id]);

  const [road, setRoad] = useState<{ signature: string; encodedPolyline: string }>();
  const signature = JSON.stringify({ routeId: area.id, pickup: pins.pickup, dropoff: pins.dropoff, stops });
  useEffect(() => {
    if (!googleMapsEnabled || !pins.pickup || !pins.dropoff || editing) return;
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
      setError(e instanceof Error ? e.message : 'Could not save address.');
    } finally { setSaveBusy(false); }
  }

  function switchTripMode(nextMode: 'one_way' | 'return') {
    setTripMode(nextMode);
    const cur = draftRef.current;
    commit({ ...cur, tripMode: nextMode, stops: nextMode === 'return' ? cur.stops.slice(0, 1) : cur.stops });
  }

  const pastedMatch = parsePastedLocation(query);
  const local = saved.filter(p => fuzzyLocalMatch(p.label + ' ' + (p.subtitle ?? ''), query)).slice(0, 5);
  const suggestions = [...remote, ...local.filter(s => !remote.some(r => km(r, s) < 0.035))].slice(0, 8);
  const pickupText = pins.pickup ? displayPlace(pins.pickup, labels.pickupLabel) : 'Location fetched';

  return <View style={{ gap: 10 }}>
    {/* FULL-BLEED CLEAN MAP HOME */}
    <View style={{ position: 'relative', borderRadius: 24, overflow: 'hidden' }}>
      <GoogleMap
        center={pins.pickup ?? area.center}
        pickup={pins.pickup}
        dropoff={pins.dropoff}
        stops={stops}
        route={roadPath}
        nearbyDrivers={nearby.drivers}
        categoryCode={selectedCategory}
        focus={focus}
        fitRoute={!!(pins.pickup && pins.dropoff)}
        height={mapHeight}
        mapType={mapType}
        onToggleMapType={onToggleMapType}
        showCenterPin={!pins.dropoff}
        centerPinLabel={locating ? 'Locating…' : 'Your usual pickup'}
        onCenterChange={pt => {
          touchedPickup.current = true;
          commit({ ...draftRef.current, pins: { ...draftRef.current.pins, pickup: pt }, labels: { ...draftRef.current.labels, pickupLabel: 'Location fetched' } });
        }}
        choose={pt => { if (!disabled && !locating) place(pt, pins.pickup ? 'dropoff' : 'pickup', undefined, false, !!pins.pickup); }}
      />

      {/* Top-right floating Orange/Amber Ongoing Trips icon button */}
      {onOpenOngoing && <Pressable accessibilityRole="button" accessibilityLabel="Ongoing trips" onPress={onOpenOngoing}
        style={({ pressed }) => ({
          position: 'absolute', top: 12, right: 12, width: 44, height: 44, borderRadius: 22,
          backgroundColor: 'white', alignItems: 'center', justifyContent: 'center',
          shadowColor: '#0B3F36', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.22, shadowRadius: 8, elevation: 5,
          opacity: pressed ? 0.8 : 1,
        })}>
        <Icon name="user" size={20} color="#E8A838" />
        {ongoingCount > 0 && <View style={{ position: 'absolute', top: 6, right: 6, width: 10, height: 10, borderRadius: 5, backgroundColor: '#EA580C', borderWidth: 1.5, borderColor: 'white' }} />}
      </Pressable>}

      {/* Bottom-left floating "Later" pill */}
      {onLaterPress && <Pressable accessibilityRole="button" accessibilityLabel="Schedule later" onPress={onLaterPress}
        style={({ pressed }) => ({
          position: 'absolute', left: 12, bottom: 14, flexDirection: 'row', alignItems: 'center', gap: 6,
          paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, backgroundColor: 'white',
          shadowColor: '#0B3F36', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.18, shadowRadius: 8, elevation: 4,
          opacity: pressed ? 0.8 : 1,
        })}>
        <Icon name="clock" size={16} color={palette['brand-primary']} />
        <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12.5, color: palette.ink }}>Later</Text>
      </Pressable>}

      {/* Bottom-right floating circular Target GPS recenter button (below Satellite tile) */}
      <Pressable accessibilityRole="button" accessibilityLabel={t('useLocation')} disabled={disabled || locating} onPress={() => void locate('pickup')}
        style={({ pressed }) => ({
          position: 'absolute', right: 12, bottom: 14, width: 44, height: 44, borderRadius: 22,
          backgroundColor: 'white', alignItems: 'center', justifyContent: 'center',
          shadowColor: '#0B3F36', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.2, shadowRadius: 8, elevation: 5,
          opacity: pressed || locating ? 0.7 : 1,
        })}>
        <Icon name="compass" size={20} color={palette['brand-primary']} />
      </Pressable>
    </View>

    {/* CLEAN PICKME-STYLE ONE-WAY / RETURN TRIP CARD */}
    <Reveal duration={220}>
      <View style={[styles.card, { padding: 0, overflow: 'hidden', gap: 0 }]}>
        {/* One way | Return trip* Segmented Header */}
        <View style={{ flexDirection: 'row', backgroundColor: '#F4F1EA', borderBottomWidth: 1, borderColor: palette.border }}>
          {([['one_way', 'One way'], ['return', 'Return trip*']] as const).map(([m, lbl]) => {
            const sel = tripMode === m;
            return <Pressable key={m} accessibilityRole="tab" accessibilityState={{ selected: sel }} onPress={() => switchTripMode(m)}
              style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingVertical: 12, backgroundColor: sel ? 'white' : 'transparent' }}>
              <View style={{ width: 17, height: 17, borderRadius: 9, borderWidth: 1.5, borderColor: sel ? palette['brand-primary'] : '#A8B3B0', backgroundColor: sel ? palette['brand-primary'] : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                {sel && <Icon name="check" size={10} color="white" />}
              </View>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13.5, color: sel ? palette.ink : palette['ink-secondary'] }}>{lbl}</Text>
            </Pressable>;
          })}
        </View>

        {/* PICKUP Row + Heart Save */}
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, paddingVertical: 12, gap: 10, borderBottomWidth: 1, borderColor: palette.border }}>
          <Text style={{ width: 58, fontSize: 11, fontFamily: 'PlusJakartaSans_700Bold', color: '#0284C7', letterSpacing: 0.5 }}>PICKUP</Text>
          <Pressable accessibilityRole="button" style={{ flex: 1 }} onPress={() => { select('pickup'); setEditing(true); setQuery(''); }}>
            <Text numberOfLines={1} style={{ fontSize: 14.5, fontFamily: 'PlusJakartaSans_700Bold', color: palette.ink }}>{pickupText}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Save pickup address" onPress={() => { setSaveLine1(pickupText); setSavedModalOpen(true); }}
            style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F8F5EE' }}>
            <Text style={{ fontSize: 17, color: palette['brand-primary'] }}>♡</Text>
          </Pressable>
        </View>

        {/* RETURN STOP Row (when Return trip selected) */}
        {tripMode === 'return' && <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, paddingVertical: 12, gap: 10, borderBottomWidth: 1, borderColor: palette.border }}>
          <Text style={{ width: 58, fontSize: 11, fontFamily: 'PlusJakartaSans_700Bold', color: '#D97706', letterSpacing: 0.5 }}>STOP</Text>
          <Pressable accessibilityRole="button" style={{ flex: 1 }} onPress={() => { select('stop'); setEditing(true); setQuery(''); }}>
            <Text numberOfLines={1} style={{ fontSize: 14.5, fontFamily: stops.length ? 'PlusJakartaSans_700Bold' : 'PlusJakartaSans_500Medium', color: stops.length ? palette.ink : palette['ink-secondary'] }}>
              {labels.returnStopLabel ?? (stops.length ? displayPlace(stops[0]) : 'Where are you going?')}
            </Text>
          </Pressable>
        </View>}

        {/* DROP Row + Plus Stop */}
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, paddingVertical: 12, gap: 10 }}>
          <Text style={{ width: 58, fontSize: 11, fontFamily: 'PlusJakartaSans_700Bold', color: '#D97706', letterSpacing: 0.5 }}>DROP</Text>
          <Pressable accessibilityRole="button" style={{ flex: 1 }} onPress={() => { select(tripMode === 'return' ? 'stop' : 'dropoff'); setEditing(true); setQuery(''); }}>
            <Text numberOfLines={1} style={{ fontSize: 14.5, fontFamily: pins.dropoff ? 'PlusJakartaSans_700Bold' : 'PlusJakartaSans_500Medium', color: tripMode === 'return' ? palette['ink-secondary'] : pins.dropoff ? palette.ink : palette['ink-secondary'] }}>
              {tripMode === 'return' ? 'Same as pickup' : pins.dropoff ? displayPlace(pins.dropoff, labels.dropoffLabel) : 'Where are you going?'}
            </Text>
          </Pressable>
          {tripMode === 'one_way' && <Pressable accessibilityRole="button" accessibilityLabel="Add stop or dropoff" onPress={() => { select(pins.dropoff ? 'stop' : 'dropoff'); setEditing(true); setQuery(''); }}
            style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F8F5EE' }}>
            <Icon name="plus" size={17} color={palette['brand-primary']} />
          </Pressable>}
        </View>
      </View>
    </Reveal>

    {/* QUICK SAVED & RECENT PLACES HORIZONTAL CAROUSEL */}
    {saved.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 9, paddingVertical: 2 }}>
      {saved.slice(0, 6).map((item, idx) => <Pressable key={item.label + idx} accessibilityRole="button"
        onPress={() => place(item, tripMode === 'return' ? 'stop' : 'dropoff', item.label, true, true)}
        style={({ pressed }) => ({
          width: 196, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 13, paddingVertical: 11,
          borderRadius: 18, backgroundColor: 'white', borderWidth: 1, borderColor: 'rgba(15,61,62,0.09)',
          shadowColor: '#0B3F36', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.06, shadowRadius: 8, elevation: 2,
          opacity: pressed ? 0.78 : 1,
        })}>
        <View style={{ width: 34, height: 34, borderRadius: 12, backgroundColor: '#FEF3C7', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={item.label.toLowerCase().includes('home') ? 'home' : item.label.toLowerCase().includes('work') ? 'briefcase' : 'mapPin'} size={16} color="#B45309" />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13, color: palette.ink }}>{item.label}</Text>
          <Text numberOfLines={1} style={{ fontSize: 11, color: palette['ink-secondary'] }}>{item.subtitle ?? 'Saved place'}</Text>
        </View>
      </Pressable>)}
    </ScrollView>}

    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}

    {/* CLEAN DESTINATION SEARCH MODAL (Semantic + Paste Links / Coordinates / Plus Codes + Book For Friend + Skip) */}
    {editing && <Modal transparent animationType="none" onRequestClose={() => { setEditing(false); setQuery(''); Keyboard.dismiss(); }}>
      <StatusBar barStyle="dark-content" backgroundColor="white" />
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: 'white' }}>
        {/* Top Bar: Back | Book For Friend Pill | Skip */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderColor: palette.border }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => { setEditing(false); setQuery(''); Keyboard.dismiss(); }}
            style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="close" size={20} color={palette.ink} />
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => {
            const next = !friendOpen;
            setFriendOpen(next);
            if (!next) onGuestNameChange?.(undefined);
            else if (guestName === undefined) onGuestNameChange?.('');
          }} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 15, paddingVertical: 8, borderRadius: 999, backgroundColor: friendOpen ? palette['brand-primary'] : '#0369A1' }}>
            <Icon name="user" size={15} color="white" />
            <Text style={{ color: 'white', fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12.5 }}>{friendOpen ? 'Booking For Friend ✓' : 'Book For Friend'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => { setEditing(false); setQuery(''); Keyboard.dismiss(); }} style={{ paddingHorizontal: 8, paddingVertical: 6 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13.5, color: palette['ink-secondary'] }}>Skip</Text>
          </Pressable>
        </View>

        {/* Book For Friend inline input */}
        {friendOpen && <View style={{ paddingHorizontal: 16, paddingVertical: 10, backgroundColor: '#F0F9FF', borderBottomWidth: 1, borderColor: '#BAE6FD', gap: 6 }}>
          <Text style={{ fontSize: 12, fontFamily: 'PlusJakartaSans_700Bold', color: '#0369A1' }}>Friend / Passenger Name</Text>
          <TextInput style={[styles.input, { minHeight: 44 }]} placeholder="Enter friend's full name" placeholderTextColor={palette['ink-secondary']}
            value={guestName ?? ''} onChangeText={v => onGuestNameChange?.(v)} maxLength={60} />
        </View>}

        {/* One way | Return trip* */}
        <View style={{ flexDirection: 'row', backgroundColor: '#F4F1EA', borderBottomWidth: 1, borderColor: palette.border }}>
          {([['one_way', 'One way'], ['return', 'Return trip*']] as const).map(([m, lbl]) => {
            const sel = tripMode === m;
            return <Pressable key={m} onPress={() => switchTripMode(m)} style={{ flex: 1, paddingVertical: 10, alignItems: 'center', backgroundColor: sel ? 'white' : 'transparent' }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13, color: sel ? palette['brand-primary'] : palette['ink-secondary'] }}>{sel ? '● ' : '○ '}{lbl}</Text>
            </Pressable>;
          })}
        </View>

        {/* PICKUP & DROP Input Rows */}
        <View style={{ paddingHorizontal: 16, paddingVertical: 10, gap: 8, borderBottomWidth: 1, borderColor: palette.border, backgroundColor: 'white' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Text style={{ width: 54, fontSize: 11, fontFamily: 'PlusJakartaSans_700Bold', color: '#0284C7' }}>PICKUP</Text>
            <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, fontFamily: 'PlusJakartaSans_700Bold', color: palette.ink }}>{pickupText}</Text>
            <Pressable onPress={() => void locate('pickup')} style={{ padding: 6 }}><Icon name="compass" size={17} color={palette['brand-primary']} /></Pressable>
          </View>
          <View style={{ height: 1, backgroundColor: palette.border }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Text style={{ width: 54, fontSize: 11, fontFamily: 'PlusJakartaSans_700Bold', color: '#D97706' }}>{active === 'stop' ? 'STOP' : 'DROP'}</Text>
            <TextInput
              autoFocus
              value={query}
              onChangeText={setQuery}
              placeholder="Where are you going? (or paste link / coords / Plus code)"
              placeholderTextColor={palette['ink-secondary']}
              maxLength={200}
              style={{ flex: 1, fontSize: 14.5, fontFamily: 'PlusJakartaSans_500Medium', color: palette.ink, paddingVertical: 6 }}
            />
            {!!query && <Pressable onPress={() => setQuery('')} style={{ padding: 4 }}><Icon name="close" size={16} color={palette['ink-secondary']} /></Pressable>}
          </View>
        </View>

        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 14, gap: 10 }}>
            {/* Dismissible Paste Links / Coordinates / Plus Code Tip */}
            {showPasteTip && !query && <View style={{ padding: 14, borderRadius: 20, backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FDE68A', gap: 6 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: palette.ink }}>Now you can paste location links</Text>
              <Text style={{ fontSize: 12.5, color: palette['ink-secondary'], lineHeight: 18 }}>Paste Google Maps links, Coordinates (6.9895, 81.0550) or Plus codes (6JRXWVG6+RF) directly above.</Text>
              <Pressable onPress={() => setShowPasteTip(false)} style={{ alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, backgroundColor: palette['brand-accent'], marginTop: 2 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: palette.ink }}>Got it</Text>
              </Pressable>
            </View>}

            {/* Pasted URL / LatLng / Plus Code Instant Match */}
            {pastedMatch && <Pressable onPress={() => place(pastedMatch, active, pastedMatch.label, true, active !== 'pickup')}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 13, borderRadius: 18, backgroundColor: '#E4F3EB', borderWidth: 1.5, borderColor: '#10B981' }}>
              <View style={{ width: 38, height: 38, borderRadius: 14, backgroundColor: palette['brand-primary'], alignItems: 'center', justifyContent: 'center' }}><Icon name="mapPin" size={18} color="white" /></View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: palette['brand-primary'] }}>Use {pastedMatch.kind}</Text>
                <Text style={{ fontSize: 12, color: '#065F46' }}>{pastedMatch.label}</Text>
              </View>
              <Icon name="navigation" size={18} color={palette['brand-primary']} />
            </Pressable>}

            {/* Quick Rows: Set Location on Map + Semantic Intent Chips */}
            <Pressable onPress={() => { setEditing(false); setQuery(''); Keyboard.dismiss(); }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 4, borderBottomWidth: 1, borderColor: palette.border }}>
              <View style={{ width: 34, height: 34, borderRadius: 12, backgroundColor: '#F3EFE6', alignItems: 'center', justifyContent: 'center' }}><Icon name="mapPin" size={17} color={palette['brand-primary']} /></View>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: palette.ink, flex: 1 }}>Set location on map</Text>
              <Icon name="navigation" size={15} color={palette['ink-secondary']} />
            </Pressable>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, paddingVertical: 2 }}>
              {INTENT_CHIPS.map(chip => <Pressable key={chip.label} onPress={() => setQuery(chip.query)}
                style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: query.toLowerCase() === chip.query ? palette['brand-primary'] : '#F5F1E8', borderWidth: 1, borderColor: palette.border }}>
                <Text style={{ fontSize: 12, fontFamily: 'PlusJakartaSans_700Bold', color: query.toLowerCase() === chip.query ? 'white' : palette['brand-primary'] }}>{chip.label}</Text>
              </Pressable>)}
            </ScrollView>

            {/* Suggestions List */}
            {suggestions.map((p, i) => <Pressable key={p.label + i} onPress={() => place(p, active, p.label, true, active !== 'pickup')}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 6, borderBottomWidth: 1, borderColor: palette.border, opacity: pressed ? 0.65 : 1 })}>
              <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: '#F3EFE6', alignItems: 'center', justifyContent: 'center' }}><Icon name="mapPin" size={16} color={palette['brand-primary']} /></View>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: palette.ink }}>{p.label}</Text>
                {(p.subtitle || p.category || p.distanceKm != null) && <Text numberOfLines={1} style={{ fontSize: 11.5, color: palette['ink-secondary'] }}>{[p.subtitle, p.category, p.distanceKm != null ? `${p.distanceKm} km` : null].filter(Boolean).join(' · ')}</Text>}
              </View>
            </Pressable>)}

            {searching && <Text style={[styles.muted, { textAlign: 'center', paddingVertical: 8 }]}>Searching nearby Sri Lanka places…</Text>}
            {!!searchError && <Text style={styles.error}>{searchError}</Text>}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>}

    {/* ADD TO SAVED ADDRESSES MODAL (Heart Button — Image 1) */}
    {savedModalOpen && <Modal transparent animationType="none" onRequestClose={() => setSavedModalOpen(false)}>
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: 'white' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderColor: palette.border }}>
          <Pressable onPress={() => setSavedModalOpen(false)} style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={20} color={palette.ink} /></Pressable>
          <Text style={[styles.heading, { fontSize: 18 }]}>Add to Saved Addresses</Text>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
          {pins.pickup && <GoogleMap center={pins.pickup} pickup={pins.pickup} height={155} mapType={mapType} showCenterPin centerPinLabel="Your selected location" />}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 13, borderRadius: 16, borderWidth: 1, borderColor: palette.border }}>
            <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: '#FEF3C7', alignItems: 'center', justifyContent: 'center' }}><Icon name="mapPin" size={16} color="#D97706" /></View>
            <Text numberOfLines={1} style={{ flex: 1, fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13.5, color: palette.ink }}>{pickupText}</Text>
          </View>
          <View style={{ gap: 6 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13, color: palette.ink }}>Save Address as*</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {['Home', 'Work', 'Gym'].map(preset => <Pressable key={preset} onPress={() => setSaveAlias(preset)}
                style={{ paddingHorizontal: 13, paddingVertical: 7, borderRadius: 999, backgroundColor: saveAlias === preset ? palette['brand-primary'] : '#F3EFE6' }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: saveAlias === preset ? 'white' : palette.ink }}>{preset}</Text>
              </Pressable>)}
            </View>
            <TextInput style={styles.input} placeholder="Eg: Home / Work" placeholderTextColor={palette['ink-secondary']} value={saveAlias} onChangeText={setSaveAlias} maxLength={30} />
          </View>
          <View style={{ gap: 6 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13, color: palette.ink }}>Address Line 1</Text>
            <TextInput style={styles.input} placeholder="Enter address" placeholderTextColor={palette['ink-secondary']} value={saveLine1} onChangeText={setSaveLine1} maxLength={80} />
          </View>
          <View style={{ gap: 6 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13, color: palette.ink }}>Address Line 2</Text>
            <TextInput style={styles.input} placeholder="Apartment, landmark (optional)" placeholderTextColor={palette['ink-secondary']} value={saveLine2} onChangeText={setSaveLine2} maxLength={80} />
          </View>
          <Button label={saveBusy ? 'Saving…' : 'Save'} disabled={saveBusy || saveAlias.trim().length < 2} onPress={() => void savePickupAddress()} />
        </ScrollView>
      </SafeAreaView>
    </Modal>}
  </View>;
}

export function DriverMap({ point }: { point: Point }) {
  return googleMapsEnabled ? <GoogleMap center={point} driver={point} follow /> : null;
}
