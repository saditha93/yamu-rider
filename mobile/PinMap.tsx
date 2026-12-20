import {palette} from './HeritageAssets';
import {useLanguage} from './Language';
import {Icon,Reveal} from './Design';
import { GoogleMap, googleMapsEnabled } from './GoogleMap';
import { request } from './client';
import { Places } from './Places';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Linking, Pressable, Text, TextInput, View } from 'react-native';
import WebView from 'react-native-webview';
import * as Location from 'expo-location';
import leaflet from './leaflet.generated.json';
import { currentPosition } from './position';
import { Button, styles } from './Shell';

export type Point = { latitude: number; longitude: number };
export type Area = { id: string; pickup: string; center?: Point; radiusKm?: number };
type Stops = { pickup?: Point; dropoff?: Point };
const line = (_p: Point) => 'Selected on map';

function documentFor(center: Point) {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https://tile.openstreetmap.org data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
  <style>${leaflet.css}html,body,#map{height:100%;margin:0}.dot{color:white;text-align:center;font:bold 16px/30px sans-serif;border-radius:50%;border:3px solid white;box-shadow:0 2px 7px #0005}.leaflet-container{background:#e5eee9}</style>
  </head><body><div id="map"></div><script>${leaflet.js}</script><script>
  const send=data=>window.ReactNativeWebView.postMessage(JSON.stringify(data));
  const map=L.map('map',{attributionControl:false,zoomControl:false}).setView([${Number(center.latitude)},${Number(center.longitude)}],14);
  L.control.zoom({position:'topright'}).addTo(map);
  const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,updateWhenIdle:true,keepBuffer:0}).addTo(map);
  let loaded=false;
  tiles.on('tileerror',()=>{if(!loaded)send({error:true})});
  tiles.on('tileload',()=>{if(!loaded){loaded=true;send({loaded:true})}});
  const pins=L.layerGroup().addTo(map);
  window.renderPins=(points,focus)=>{
    pins.clearLayers();
    for(const key of ['pickup','dropoff']){
      const p=points[key];if(!p)continue;
      const here=[p.latitude,p.longitude],first=key==='pickup';
      const icon=L.divIcon({className:'',iconSize:[36,36],html:'<div class="dot" style="background:'+(first?'#123a34':'#af4e18')+'">'+(first?'A':'B')+'</div>'});
      L.marker(here,{icon,interactive:false}).addTo(pins);
      if(focus===key)map.setView(here,15);
    }
  };
  let driver;
  window.showDriver=(lat,lon,follow)=>{
    const here=[lat,lon];
    if(!driver){
      const icon=L.divIcon({className:'',iconSize:[40,40],html:'<div class="dot" style="background:#ffbc36;color:#123a34;line-height:34px"><svg width="24" height="24" viewBox="0 0 24 24" style="vertical-align:middle" fill="currentColor"><path d="M5 5h14l3 8v6h-3v-2H5v2H2v-6zm2 2-2 5h14l-2-5z" fill-rule="evenodd"/><circle cx="6" cy="14.5" r="1.2" fill="white"/><circle cx="18" cy="14.5" r="1.2" fill="white"/></svg></div>'});
      driver=L.marker(here,{icon,interactive:false,title:'Driver'}).addTo(map);
      map.setView(here,16);
    } else {
      driver.setLatLng(here);
      if(follow)map.panTo(here,{animate:false});
    }
  };
  map.on('dragstart',()=>{if(driver)send({dragged:true})});
  map.on('click',e=>send({latitude:e.latlng.lat,longitude:e.latlng.wrap().lng}));
  </script></body></html>`;
}

export type RideDraft={pins:Stops;stops:Point[];labels:{pickupLabel?:string;dropoffLabel?:string}};
type Suggestion=Point & {label:string};
const emptyDraft:RideDraft={pins:{},stops:[],labels:{}};
function km(a:Point,b:Point){const rad=Math.PI/180;const dLat=(a.latitude-b.latitude)*rad;const dLon=(a.longitude-b.longitude)*rad;const h=Math.sin(dLat/2)**2+Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin(dLon/2)**2;return 12742*Math.asin(Math.sqrt(Math.min(1,h)));}

export function PinMap({area,disabled,quote,initial,onDraft}: {
  area:Area & {center:Point};disabled:boolean;initial?:RideDraft;onDraft:(draft:RideDraft)=>void;
  quote:(pickup:Point,dropoff:Point,stops:Point[],labels:RideDraft['labels'])=>void;
}){
  const {t}=useLanguage();
  const ref=useRef<WebView>(null);
  const [active,select]=useState<keyof Stops>(initial?.pins.dropoff&&!initial.pins.pickup?'pickup':'dropoff');
  const [draft,setDraft]=useState<RideDraft>(initial??emptyDraft);
  const {pins,stops,labels}=draft;
  const [addingStop,setAddingStop]=useState(false);
  const [locating,setLocating]=useState(false);
  const [error,setError]=useState('');
  const [failed,setFailed]=useState(false);
  const [query,setQuery]=useState('');
  const [editing,setEditing]=useState(false);
  const [saved,setSaved]=useState<Suggestion[]>([]);
  const [remote,setRemote]=useState<Suggestion[]>([]);
  const [searching,setSearching]=useState(false);
  const [searchError,setSearchError]=useState('');
  const [focus,setFocus]=useState<Point>();
  const input=useRef<TextInput>(null);
  const remaining=useRef(12);
  const mounted=useRef(true);
  const touchedPickup=useRef(!!initial?.pins.pickup);
  const draftRef=useRef(draft);draftRef.current=draft;
  function commit(next:RideDraft){draftRef.current=next;setDraft(next);onDraft(next);}
  const source=useMemo(()=>({html:documentFor(area.center),baseUrl:'https://yamu.taxi/'}),[area.center.latitude,area.center.longitude]);
  function draw(next:Stops,focusKey=''){ref.current?.injectJavaScript('window.renderPins?.('+JSON.stringify(next)+','+JSON.stringify(focusKey)+');true;');}
  function inside(point:Point){return km(area.center,point)<=(area.radiusKm??20);}
  function place(point:Point,key:keyof Stops| 'stop',label?:string,pan=false){
    point={latitude:point.latitude,longitude:point.longitude};
    if(!inside(point)){setError(t('outsideArea'));return;}
    const previous=draftRef.current;
    if(key==='stop'){
      if(previous.stops.length<3)commit({...previous,stops:[...previous.stops,point]});
      setAddingStop(false);
    }else{
      if(key==='pickup')touchedPickup.current=true;
      const next={...previous,pins:{...previous.pins,[key]:point},labels:{...previous.labels,[key+'Label']:label}};
      commit(next);draw(next.pins,pan?key:'');if(pan)setFocus(point);
      select(key==='pickup'?'dropoff':next.pins.pickup?'dropoff':'pickup');
    }
    setEditing(false);setQuery('');setRemote([]);setSearchError('');setError('');Keyboard.dismiss();
  }
  useEffect(()=>{
    mounted.current=true;const ctrl=new AbortController();
    request<{enabled:boolean;saved:(Point&{label:string|null})[];recent:(Point&{label:string|null})[]}>('places/'+area.id,undefined,ctrl.signal).then(value=>{
      if(ctrl.signal.aborted||!value.enabled)return;
      setSaved([...value.saved,...value.recent].filter(p=>inside(p)).map(p=>({...p,label:p.label??'Recent destination'})));
    }).catch(()=>{});
    if(!initial?.pins.pickup)void Location.getForegroundPermissionsAsync().then(async permission=>{
      if(!permission.granted||!mounted.current||touchedPickup.current)return;
      const fix=await Location.getLastKnownPositionAsync({maxAge:30000,requiredAccuracy:100});
      if(fix&&mounted.current&&!touchedPickup.current&&inside(fix.coords)){
        const point={latitude:fix.coords.latitude,longitude:fix.coords.longitude};const previous=draftRef.current;
        commit({...previous,pins:{...previous.pins,pickup:point},labels:{...previous.labels,pickupLabel:'Current location'}});setFocus(point);draw({...previous.pins,pickup:point},'pickup');
      }
    }).catch(()=>{});
    return()=>{mounted.current=false;ctrl.abort();};
  },[area.id]);
  useEffect(()=>{
    setRemote([]);setSearchError('');setSearching(false);
    const text=query.trim();if(!editing||disabled||!googleMapsEnabled||text.length<3)return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      if(remaining.current<=0){setSearchError('Search limit reached. Choose a saved place or map pin.');return;}
      remaining.current--;setSearching(true);
      try{const results=await request<Suggestion[]>('map-address',{address:text,routeId:area.id},controller.signal);if(!controller.signal.aborted)setRemote(results);}
      catch(e){if(!controller.signal.aborted)setSearchError(e instanceof Error?e.message:'Search unavailable. Choose on map.');}
      finally{if(!controller.signal.aborted)setSearching(false);}
    },750);
    return()=>{clearTimeout(timer);controller.abort();};
  },[query,editing,disabled,area.id]);
  async function locate(){
    setLocating(true);setError('');touchedPickup.current=true;
    try{const access=await Location.requestForegroundPermissionsAsync();if(!access.granted){setError(t('gpsError'));return;}
      const fix=await currentPosition();if(fix.coords.accuracy==null||fix.coords.accuracy>100)throw Error();
      if(mounted.current)place({latitude:fix.coords.latitude,longitude:fix.coords.longitude},'pickup','Current location',true);
    }catch{if(mounted.current)setError(t('gpsError'));}
    finally{if(mounted.current)setLocating(false);}
  }
  function startEdit(key:keyof Stops){select(key);setAddingStop(false);setQuery('');setEditing(true);setRemote([]);setSearchError('');}
  const local=saved.filter(p=>!query.trim()||p.label.toLowerCase().includes(query.trim().toLowerCase())).slice(0,4);
  const suggestions=[...local,...remote.filter(p=>!local.some(s=>km(p,s)<.025))].slice(0,6);
  function chooseMap(point:Point){if(!disabled&&!locating)place(point,addingStop?'stop':active);}
  function swapRoute(){
    if(!pins.pickup||!pins.dropoff)return;
    const next={pins:{pickup:pins.dropoff,dropoff:pins.pickup},stops:[...stops].reverse(),labels:{
      pickupLabel:labels.dropoffLabel,dropoffLabel:labels.pickupLabel,
    }};
    touchedPickup.current=true;
    setEditing(false);setQuery('');setAddingStop(false);setError('');Keyboard.dismiss();
    commit(next);draw(next.pins);
  }
  return <View style={{gap:12}}>
    <View style={styles.card}>
      {(['pickup','dropoff'] as const).map(key=><View key={key} style={{flexDirection:'row',alignItems:'center',gap:12}}><View style={{width:22,height:22,borderRadius:key==='pickup'?11:6,backgroundColor:key==='pickup'?palette['vivid-emerald']:palette['vivid-coral'],alignItems:'center',justifyContent:'center'}}><Text style={{color:'white',fontWeight:'900',fontSize:12}}>{key==='pickup'?'A':'B'}</Text></View>
        <View style={{flex:1,minWidth:0,paddingHorizontal:10,paddingVertical:8,borderWidth:1.5,borderColor:editing&&active===key?palette['brand-primary']:palette.border,borderRadius:11,backgroundColor:palette['bg-surface']}}><Text style={{fontSize:13,fontWeight:'700',color:palette['ink-secondary']}}>{key==='pickup'?t('pickup'):t('destination')}</Text>
          {editing&&active===key?<TextInput ref={input} autoFocus accessibilityLabel={key==='pickup'?t('choosePickup'):t('chooseDestination')} value={query} onChangeText={setQuery} placeholder={key==='pickup'?t('choosePickup'):t('whereTo')} placeholderTextColor="#657873" maxLength={160} editable={!disabled} style={[styles.input,{borderWidth:0,paddingHorizontal:0,minHeight:42,fontWeight:'600'}]}/>:<Pressable accessibilityRole="button" accessibilityLabel={key==='pickup'?t('choosePickup'):t('chooseDestination')} disabled={disabled||locating} onPress={()=>startEdit(key)} style={{minHeight:42,justifyContent:'center'}}><Text style={[styles.body,{fontWeight:'700',fontSize:18}]}>{pins[key]?(labels[key+'Label' as keyof typeof labels]??t('selectedMap')):key==='pickup'?t('choosePickup'):t('whereTo')}</Text></Pressable>}
        </View>{editing&&active===key?<Pressable accessibilityRole="button" accessibilityLabel={t('closeSearch')} onPress={()=>{setEditing(false);setQuery('');Keyboard.dismiss();}} style={{padding:10}}><Icon name="close"/></Pressable>:<Icon name={key==='dropoff'?'navigation':'search'} size={18}/>}</View>)}
      <Button secondary icon="swap" label={t('swapRoute')} disabled={disabled||locating||!pins.pickup||!pins.dropoff} onPress={swapRoute}/>
      <Button secondary icon="location" label={locating?t('locating'):t('useLocation')} disabled={disabled||locating} onPress={()=>void locate()}/>
    </View>
    {editing&&<Reveal><View style={styles.card}>
      <Text style={styles.heading}>{query.trim()?t('nearby'):t('saved')}</Text>
      {suggestions.map((p,i)=><Pressable accessibilityRole="button" key={p.label+i} disabled={disabled} onPress={()=>place(p,active,p.label,true)} style={{minHeight:54,flexDirection:'row',gap:12,alignItems:'center',borderBottomWidth:1,borderBottomColor:'#e4ece7',paddingVertical:7}}><Icon name="pin"/><Text style={[styles.body,{flex:1}]}>{p.label}</Text><Icon name="arrow" size={19}/></Pressable>)}
      {searching&&<Text accessibilityLiveRegion="polite" style={styles.muted}>Finding places nearby…</Text>}
      {!searching&&!suggestions.length&&<Text style={styles.muted}>{query.trim().length<3?'Type at least 3 letters or choose a map pin.':'No nearby matches. Try another name or the map.'}</Text>}
      {!!searchError&&<Text accessibilityRole="alert" style={styles.error}>{searchError}</Text>}
      {remote.length>0&&<Text style={styles.muted}>Google Maps</Text>}
      <Button icon="pin" secondary label={t('chooseMap')} onPress={()=>{setEditing(false);setQuery('');Keyboard.dismiss();}}/>
    </View></Reveal>}
    <Text style={styles.heading}>{addingStop?'Choose a stop':!pins.pickup?t('choosePickup'):!pins.dropoff?t('chooseDestination'):t('rideLocations')}</Text>
    {googleMapsEnabled?<GoogleMap center={area.center} pickup={pins.pickup} dropoff={pins.dropoff} stops={stops} focus={focus} height={320} choose={chooseMap}/>:<View style={{height:320,borderRadius:16,overflow:'hidden'}}><WebView ref={ref} source={source} originWhitelist={['*']} javaScriptCanOpenWindowsAutomatically={false} onShouldStartLoadWithRequest={e=>e.url==='https://yamu.taxi/'||e.url==='about:blank'} applicationNameForUserAgent="YamuTaxiRider/0.1 (https://yamu.taxi/)" cacheEnabled allowFileAccess={false} mixedContentMode="never" onError={()=>setFailed(true)} onLoadEnd={()=>draw(pins)} onMessage={e=>{try{const point=JSON.parse(e.nativeEvent.data);if(point.loaded||point.error){setFailed(!!point.error);return;}if(Number.isFinite(point.latitude)&&Number.isFinite(point.longitude))chooseMap({latitude:point.latitude,longitude:point.longitude});}catch{setError('Select the map pin again.');}}}/><Attribution onError={()=>setError('Could not open attribution.')}/></View>}
    {failed&&<Text style={styles.error}>Map unavailable. Try selecting a saved place.</Text>}
    {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    {stops.map((p,i)=><View key={i} style={{flexDirection:'row',alignItems:'center',gap:12}}><Icon name="pin"/><Text style={[styles.body,{flex:1}]}>Stop {i+1}</Text><Pressable accessibilityRole="button" accessibilityLabel={'Remove stop '+(i+1)} disabled={disabled} onPress={()=>commit({...draftRef.current,stops:draftRef.current.stops.filter((_,j)=>i!==j)})} style={{padding:12}}><Icon name="close"/></Pressable></View>)}
    <Button icon="plus" secondary label={addingStop?'Tap map to place stop':t('addStop')} disabled={disabled||stops.length>=3||addingStop} onPress={()=>{setAddingStop(true);setEditing(false);setQuery('');Keyboard.dismiss();}}/>
    <Button icon="wallet" label={t('seePrice')} disabled={disabled||locating||addingStop||editing||!pins.pickup||!pins.dropoff} onPress={()=>quote(pins.pickup!,pins.dropoff!,stops,labels)}/>
    <Places routeId={area.id} pickup={pins.pickup} dropoff={pins.dropoff} disabled={disabled||locating} choose={(point,key)=>place(point,key,undefined,true)}/>
  </View>;
}

function Attribution({onError}: {onError: () => void}) {
  return <Pressable accessibilityRole="link" style={{position:'absolute',bottom:0,right:0,backgroundColor:'white',padding:4}}
        onPress={()=>void Linking.openURL('https://www.openstreetmap.org/copyright').catch(()=>onError())}>
        <Text style={{fontSize:12,color:'#123a34'}}>© OpenStreetMap contributors</Text>
      </Pressable>;
}

export function DriverMap({ point }: { point: Point }) {
  const ref = useRef<WebView>(null);
  const [following, setFollowing] = useState(true);
  const [failed, setFailed] = useState(false);
  // Keep one map for this trip. The next GPS fix moves the marker without reloading tiles.
  const [source] = useState(() => ({ html: documentFor(point), baseUrl: 'https://yamu.taxi/' }));
  const { latitude, longitude } = point;
  function update() {
    ref.current?.injectJavaScript('window.showDriver?.(' + [Number(latitude),Number(longitude),following].join(',') + ');true;');
  }
  useEffect(update, [latitude, longitude, following]);
  if(googleMapsEnabled) return <GoogleMap center={point} driver={point} follow />;
  return <>
    <View style={{height:218, borderRadius:16, overflow:'hidden'}}>
      <WebView ref={ref} source={source} accessibilityLabel="Driver location map"
        originWhitelist={['https://yamu.taxi']} javaScriptCanOpenWindowsAutomatically={false}
        onShouldStartLoadWithRequest={e=>e.url==='https://yamu.taxi/' || e.url==='about:blank'}
        applicationNameForUserAgent="YamuTaxiRider/0.1 (https://yamu.taxi)" cacheEnabled
        allowFileAccess={false} mixedContentMode="never" onError={()=>setFailed(true)}
        onLoadEnd={update} onMessage={event=>{
          try {
            const data = JSON.parse(event.nativeEvent.data);
            if (data.dragged) setFollowing(false);
            if (data.loaded || data.error) setFailed(!!data.error);
          } catch { setFailed(true); }
        }} />
      <Attribution onError={()=>setFailed(true)} />
    </View>
    {failed && <Text style={styles.error}>Map unavailable. Try Google Maps below.</Text>}
    {!following && <Button secondary label="Follow driver" onPress={()=>setFollowing(true)} />}
  </>;
}
