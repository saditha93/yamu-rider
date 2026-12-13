import { useMemo, useRef, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import WebView from 'react-native-webview';
import * as Location from 'expo-location';
import leaflet from './leaflet.generated.json';
import { currentPosition } from './position';
import { Button, styles } from './Shell';

export type Point = { latitude: number; longitude: number };
export type Area = { id: string; pickup: string; center?: Point; radiusKm?: number };
type Stops = { pickup?: Point; dropoff?: Point };
const line = (p: Point) => p.latitude.toFixed(5) + ', ' + p.longitude.toFixed(5);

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
  map.on('click',e=>send({latitude:e.latlng.lat,longitude:e.latlng.wrap().lng}));
  </script></body></html>`;
}

export function PinMap({ area, disabled, quote }: {
  area: Area & { center: Point }; disabled: boolean; quote: (pickup: Point, dropoff: Point) => void;
}) {
  const ref = useRef<WebView>(null);
  const [active, select] = useState<keyof Stops>('pickup');
  const [pins, setPins] = useState<Stops>({});
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [failed, setFailed] = useState(false);
  const source = useMemo(() => ({ html: documentFor(area.center), baseUrl: 'https://yamu.taxi/' }),
    [area.center.latitude, area.center.longitude]);
  function draw(next: Stops, focus = '') {
    ref.current?.injectJavaScript('window.renderPins?.(' + JSON.stringify(next) + ',' + JSON.stringify(focus) + ');true;');
  }
  function place(point: Point, gps = false) {
    const key = gps ? 'pickup' : active;
    const next = { ...pins, [key]: point };
    setPins(next);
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
    <Text style={styles.muted}>Tap the map to set your {active === 'pickup' ? 'pickup' : 'drop-off'}. Both pins must be within {area.radiusKm} km of {area.pickup}.</Text>
    <View style={{height:275, borderRadius:16, overflow:'hidden'}}>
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
      <Pressable accessibilityRole="link" style={{position:'absolute',bottom:0,right:0,backgroundColor:'white',padding:4}}
        onPress={()=>void Linking.openURL('https://www.openstreetmap.org/copyright').catch(()=>setError('Could not open attribution.'))}>
        <Text style={{fontSize:12,color:'#123a34'}}>© OpenStreetMap contributors</Text>
      </Pressable>
    </View>
    {failed && <Text style={styles.error}>Map unavailable. Check your connection or choose a preset route.</Text>}
    {(['pickup','dropoff'] as const).map(key=><Pressable key={key} accessibilityRole="button" accessibilityState={{selected:key===active}}
      disabled={disabled || locating} onPress={()=>select(key)} style={{padding:12,borderRadius:12,backgroundColor:key===active?'#ffe1a2':'white'}}>
      <Text style={[styles.body,{fontWeight:'700'}]}>{key==='pickup'?'A   Pickup':'B   Drop-off'}  ·  {pins[key]?line(pins[key]):'Tap to choose'}</Text>
    </Pressable>)}
    {!!error && <Text style={styles.error}>{error}</Text>}
    <Button secondary label={locating?'Finding you…':'Use my GPS for pickup'} disabled={disabled || locating} onPress={()=>void locate()} />
    <Button label="Get map fare" disabled={disabled || locating || failed || !pins.pickup || !pins.dropoff}
      onPress={()=>quote(pins.pickup!,pins.dropoff!)} />
  </View>;
}
