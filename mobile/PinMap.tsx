import {Icon} from './Design';
import { GoogleMap, googleMapsEnabled } from './GoogleMap';
import { request } from './client';
import { Places } from './Places';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, Text, TextInput, View } from 'react-native';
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

export function PinMap({ area, disabled, quote }: {
  area: Area & { center: Point }; disabled: boolean; quote: (pickup: Point, dropoff: Point, stops:Point[],labels:{pickupLabel?:string;dropoffLabel?:string}) => void;
}) {
  const ref = useRef<WebView>(null);
  const [active, select] = useState<keyof Stops>('pickup');
  const [stops,setStops]=useState<Point[]>([]);
  const [addingStop,setAddingStop]=useState(false);
  const [pins, setPins] = useState<Stops>({});
  const [labels,setLabels]=useState<{pickupLabel?:string;dropoffLabel?:string}>({});
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [failed, setFailed] = useState(false);
  const [address,setAddress] = useState('');
  const [results,setResults] = useState<(Point & {label:string})[]>([]);
  const [searching,setSearching] = useState(false);
  async function search() {
    setSearching(true); setResults([]); setError('');
    try {
      const found=await request<(Point & {label:string})[]>('map-address',{address:address.trim()});
      setResults(found);
      if(!found.length)setError('No address found. Try another name.');
    } catch(e) {setError(e instanceof Error?e.message:'Address search unavailable.');}
    finally {setSearching(false);}
  }
  const source = useMemo(() => ({ html: documentFor(area.center), baseUrl: 'https://yamu.taxi/' }),
    [area.center.latitude, area.center.longitude]);
  function draw(next: Stops, focus = '') {
    ref.current?.injectJavaScript('window.renderPins?.(' + JSON.stringify(next) + ',' + JSON.stringify(focus) + ');true;');
  }
  function place(point: Point, gps = false, label?:string) {
    if(addingStop && !gps){setStops(old=>old.length<3?[...old,point]:old);setAddingStop(false);return;}
    const key = gps ? 'pickup' : active;
    const next = { ...pins, [key]: point };
    setPins(next);
    setLabels(old=>({...old,[key+"Label"]:label}));
    draw(next, gps ? key : '');
    setError('');
    if (key === 'pickup') select('dropoff');
  }
  async function locate() {
    setLocating(true);
    try {
      const access = await Location.requestForegroundPermissionsAsync();
      if (!access.granted) { setError('Location access is off. Tap the map to set pickup.'); return; }
      const fix = await currentPosition();
      if (fix.coords.accuracy == null || fix.coords.accuracy > 100) throw Error();
      place({ latitude: fix.coords.latitude, longitude: fix.coords.longitude }, true);
    } catch { setError('GPS unavailable. Tap the map to set pickup.'); }
    finally { setLocating(false); }
  }
  return <View style={{gap:10}}>
    <View style={{flexDirection:"row",alignItems:"center",gap:12,backgroundColor:"#e3f0ea",padding:12,borderRadius:14}}><Icon name="pin" size={30}/><View style={{flex:1}}><Text style={styles.heading}>{addingStop?"Add a stop":active==="pickup"?"1. Choose pick up":"2. Choose destination"}</Text><Text style={styles.muted}>Tap the map or search for a place.</Text></View></View>
    {googleMapsEnabled && <>
      <TextInput style={styles.input} value={address} onChangeText={setAddress} placeholder="Search an address in Sri Lanka" maxLength={160} editable={!searching && !disabled}/>
      <Button icon="search" secondary label={searching?'Searching…':'Search address'} disabled={searching || disabled || address.trim().length<3} onPress={()=>void search()}/>
      {results.map(result=><Button key={result.label+result.latitude} secondary label={result.label} disabled={disabled} onPress={()=>{place({latitude:result.latitude,longitude:result.longitude},false,result.label);setResults([]);setAddress('');}}/>)}
    </>}
    {googleMapsEnabled ? <GoogleMap center={area.center} pickup={pins.pickup} dropoff={pins.dropoff} stops={stops}
      choose={point=>{if(!disabled && !locating) place(point);}}/> : <View style={{height:275, borderRadius:16, overflow:'hidden'}}>
      <WebView ref={ref} source={source} originWhitelist={['*']} javaScriptCanOpenWindowsAutomatically={false}
        onShouldStartLoadWithRequest={e => e.url === 'https://yamu.taxi/' || e.url === 'about:blank'}
        applicationNameForUserAgent="YamuTaxiRider/0.1 (https://yamu.taxi)" cacheEnabled
        allowFileAccess={false} mixedContentMode="never" onError={()=>setFailed(true)}
        onLoadEnd={()=>draw(pins)} onMessage={e=>{
          try {
            const p = JSON.parse(e.nativeEvent.data);
            if (p.loaded || p.error) { setFailed(!!p.error); return; }
            if (!locating && !disabled && Number.isFinite(p.latitude) && Number.isFinite(p.longitude))
              place({latitude:+p.latitude.toFixed(5),longitude:+p.longitude.toFixed(5)});
          } catch { setError('Please select the pin again.'); }
        }} />
      <Attribution onError={()=>setError('Could not open attribution.')} />
    </View>}
    {failed && <Text style={styles.error}>Map unavailable. Check your connection or choose a preset route.</Text>}
    {(['pickup','dropoff'] as const).map(key=><Pressable key={key} accessibilityRole="button" accessibilityState={{selected:key===active}}
      disabled={disabled || locating} onPress={()=>select(key)} style={{padding:12,borderRadius:12,backgroundColor:key===active?'#ffe1a2':'white'}}>
      <View style={{flexDirection:'row',alignItems:'center',gap:12}}><Icon name={key==='pickup'?'pin':'route'} size={28}/><View style={{flex:1}}><Text style={[styles.body,{fontWeight:'700'}]}>{key==='pickup'?'Pick up':'Destination'}</Text><Text style={styles.muted}>{pins[key]?(labels[key+'Label' as keyof typeof labels]??line(pins[key])):'Tap to choose'}</Text></View>{pins[key]&&<Icon name='check'/>}</View>
    </Pressable>)}
    {!!error && <Text style={styles.error}>{error}</Text>}
    <Button icon="location" secondary label={locating?'Finding you…':'Use my GPS for pickup'} disabled={disabled || locating} onPress={()=>void locate()} />
    <Places routeId={area.id} pickup={pins.pickup} dropoff={pins.dropoff} disabled={disabled || locating}
      choose={(point,key) => {
        const next = { ...pins, [key]:point };
        setPins(next);
        setLabels(old=>({...old,[key+"Label"]:undefined}));
        draw(next,key);
        setError('');
        select(key === 'pickup' ? 'dropoff' : 'pickup');
      }} />
    {stops.map((p,i)=><View key={i}><Text style={styles.body}>Stop {i+1} · {line(p)}</Text><Button secondary label={'Remove stop '+(i+1)} disabled={disabled} onPress={()=>setStops(old=>old.filter((_,j)=>i!==j))}/></View>)}
    <Button icon="plus" secondary label={addingStop?'Tap map to place stop':'Add intermediate stop'} disabled={disabled||stops.length>=3||addingStop} onPress={()=>setAddingStop(true)}/>
    <Button icon="wallet" label="See price" disabled={disabled || locating || failed || !pins.pickup || !pins.dropoff}
      onPress={()=>quote(pins.pickup!,pins.dropoff!,stops,labels)} />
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
