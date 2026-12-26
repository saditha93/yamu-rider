import { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { LatLng } from 'react-native-maps';
import leaflet from './leaflet.generated.json';
import { palette } from './HeritageAssets';

type OpenMapProps = {
  center: LatLng;
  pickup?: LatLng;
  dropoff?: LatLng;
  driver?: LatLng;
  heading?: number;
  nearbyDrivers?: (LatLng & { categoryCode?: string })[];
  stops?: LatLng[];
  route?: LatLng[];
  searching?: boolean;
  choose?: (point: LatLng) => void;
  follow?: boolean;
  focus?: LatLng;
  height?: number;
  fitRoute?: boolean;
};

export function OpenMap({
  center, pickup, dropoff, driver, heading = 0, nearbyDrivers = [], stops = [], route,
  searching = false, choose, follow = false, focus, height = 275, fitRoute = false,
}: OpenMapProps) {
  const webRef = useRef<WebView>(null);

  const html = useMemo(() => `<!doctype html>
<html>
<head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
<style>
${leaflet.css}
html,body,#map{margin:0;padding:0;width:100%;height:100%;background:#E9F0EC;}
.yamu-pin{display:flex;align-items:center;justify-content:center;border-radius:999px;color:#fff;font-weight:800;font-family:sans-serif;font-size:12px;border:2px solid #fff;box-shadow:0 3px 8px rgba(15,61,62,.35);}
.yamu-radar-wrap{position:relative;width:120px;height:120px;pointer-events:none;}
.yamu-radar-ring{position:absolute;inset:0;border-radius:999px;border:2.5px solid #0F3D3E;background:rgba(15,61,62,.14);animation:yamuRadar 1.9s cubic-bezier(.15,.6,.35,1) infinite;}
.yamu-radar-ring.r2{border-color:#E8A838;background:rgba(232,168,56,.10);animation-delay:.75s;}
@keyframes yamuRadar{0%{transform:scale(.18);opacity:.92;}100%{transform:scale(1.15);opacity:0;}}
</style>
</head>
<body>
<div id="map"></div>
<script>${leaflet.js}</script>
<script>
const map = L.map('map', { zoomControl: false, attributionControl: false }).setView([${center.latitude}, ${center.longitude}], 14);
L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19 }).addTo(map);
const layer = L.layerGroup().addTo(map);
map.on('click', function(e) {
  if (window.ReactNativeWebView) {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'click', latitude: e.latlng.lat, longitude: e.latlng.lng }));
  }
});
window.__yamuUpdate = function(state) {
  layer.clearLayers();
  if (state.route && state.route.length > 1) {
    const latlngs = state.route.map(p => [p.latitude, p.longitude]);
    L.polyline(latlngs, { color: '#0F3D3E', weight: 6, opacity: 0.9 }).addTo(layer);
    L.polyline(latlngs, { color: '#E8A838', weight: 2.5, dashArray: '8 10', opacity: 0.95 }).addTo(layer);
  }
  if (state.searching && state.pickup) {
    const radarIcon = L.divIcon({
      className: '',
      html: '<div class="yamu-radar-wrap"><div class="yamu-radar-ring"></div><div class="yamu-radar-ring r2"></div></div>',
      iconSize: [120, 120],
      iconAnchor: [60, 60],
    });
    L.marker([state.pickup.latitude, state.pickup.longitude], { icon: radarIcon, interactive: false }).addTo(layer);
  }
  if (state.pickup) {
    const icon = L.divIcon({
      className: '',
      html: '<svg width="32" height="40" viewBox="0 0 36 44" fill="none"><path d="M18 4C11.37 4 6 9.37 6 16C6 24.5 18 39 18 39C18 39 30 24.5 30 16C30 9.37 24.63 4 18 4Z" fill="#0F3D3E" stroke="#FFFFFF" stroke-width="2.5"/><circle cx="18" cy="16" r="5.5" fill="#10B981" stroke="#FFFFFF" stroke-width="2"/></svg>',
      iconSize: [32, 40],
      iconAnchor: [16, 36],
    });
    L.marker([state.pickup.latitude, state.pickup.longitude], { icon }).addTo(layer);
  }
  (state.stops || []).forEach((s, i) => {
    const icon = L.divIcon({ className: '', html: '<div class="yamu-pin" style="width:22px;height:22px;background:#E8A838;color:#0F3D3E;">'+(i+1)+'</div>', iconSize: [22,22], iconAnchor: [11,11] });
    L.marker([s.latitude, s.longitude], { icon }).addTo(layer);
  });
  if (state.dropoff) {
    const icon = L.divIcon({
      className: '',
      html: '<svg width="32" height="40" viewBox="0 0 36 44" fill="none"><path d="M18 4C11.37 4 6 9.37 6 16C6 24.5 18 39 18 39C18 39 30 24.5 30 16C30 9.37 24.63 4 18 4Z" fill="#E11D48" stroke="#FFFFFF" stroke-width="2.5"/><rect x="13.5" y="11.5" width="9" height="9" rx="2.5" fill="#E8A838" stroke="#FFFFFF" stroke-width="1.8"/></svg>',
      iconSize: [32, 40],
      iconAnchor: [16, 36],
    });
    L.marker([state.dropoff.latitude, state.dropoff.longitude], { icon }).addTo(layer);
  }
  const carSvg = (rot, sz) => '<svg width="'+sz+'" height="'+sz+'" viewBox="0 0 36 36" style="transform:rotate('+rot+'deg);filter:drop-shadow(0 2px 4px rgba(15,61,62,.4));"><rect x="9" y="5" width="18" height="26" rx="7" fill="#0F3D3E" stroke="#E8A838" stroke-width="2"/><rect x="12" y="10" width="12" height="7" rx="2" fill="#E8A838" fill-opacity="0.85"/><circle cx="13" cy="7" r="1.5" fill="#FFF"/><circle cx="23" cy="7" r="1.5" fill="#FFF"/></svg>';
  if (!state.driver && state.nearbyDrivers) {
    state.nearbyDrivers.forEach((d, idx) => {
      const icon = L.divIcon({ className: '', html: carSvg((idx * 55) % 360, 26), iconSize: [26,26], iconAnchor: [13,13] });
      L.marker([d.latitude, d.longitude], { icon }).addTo(layer);
    });
  }
  if (state.driver) {
    const icon = L.divIcon({ className: '', html: carSvg(state.heading || 0, 34), iconSize: [34,34], iconAnchor: [17,17] });
    L.marker([state.driver.latitude, state.driver.longitude], { icon }).addTo(layer);
    if (state.follow) map.panTo([state.driver.latitude, state.driver.longitude]);
  }
  if (state.fitRoute && state.pickup && state.dropoff) {
    const pts = [state.pickup, ...(state.stops || []), state.dropoff].map(p => [p.latitude, p.longitude]);
    map.fitBounds(L.latLngBounds(pts), { padding: [32, 32] });
  } else if (state.focus) {
    map.setView([state.focus.latitude, state.focus.longitude], Math.max(map.getZoom(), 15), { animate: true });
  }
};
</script>
</body>
</html>`, []);

  const statePayload = useMemo(() => JSON.stringify({
    pickup, dropoff, driver, heading, nearbyDrivers, stops, route, searching, follow, focus, fitRoute,
  }), [pickup, dropoff, driver, heading, nearbyDrivers, stops, route, searching, follow, focus, fitRoute]);

  useEffect(() => {
    webRef.current?.injectJavaScript(`window.__yamuUpdate && window.__yamuUpdate(${statePayload}); true;`);
  }, [statePayload]);

  return (
    <View style={{ height, borderRadius: 16, overflow: 'hidden', position: 'relative' }}>
      <WebView
        ref={webRef}
        originWhitelist={['*']}
        source={{ html }}
        style={{ flex: 1 }}
        scrollEnabled={false}
        onLoadEnd={() => {
          webRef.current?.injectJavaScript(`window.__yamuUpdate && window.__yamuUpdate(${statePayload}); true;`);
        }}
        onMessage={event => {
          if (!choose) return;
          try {
            const msg = JSON.parse(event.nativeEvent.data);
            if (msg.type === 'click' && Number.isFinite(msg.latitude) && Number.isFinite(msg.longitude)) {
              choose({ latitude: msg.latitude, longitude: msg.longitude });
            }
          } catch {}
        }}
      />
    </View>
  );
}
