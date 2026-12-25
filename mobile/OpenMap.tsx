import { useEffect, useMemo, useRef } from 'react';
import { View, Text } from 'react-native';
import { WebView } from 'react-native-webview';
import type { LatLng } from 'react-native-maps';
import leaflet from './leaflet.generated.json';
import { palette } from './HeritageAssets';

type OpenMapProps = {
  center: LatLng;
  pickup?: LatLng;
  dropoff?: LatLng;
  driver?: LatLng;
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
  center, pickup, dropoff, driver, nearbyDrivers = [], stops = [], route,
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
.yamu-car{width:22px;height:22px;border-radius:999px;background:#0F3D3E;border:2px solid #E8A838;display:flex;align-items:center;justify-content:center;color:#E8A838;font-size:11px;font-weight:900;box-shadow:0 2px 6px rgba(0,0,0,.28);}
</style>
</head>
<body>
<div id="map"></div>
<script>${leaflet.js}</script>
<script>
const map = L.map('map', { zoomControl: false, attributionControl: false }).setView([${center.latitude}, ${center.longitude}], 14);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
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
    L.circle([state.pickup.latitude, state.pickup.longitude], { radius: 420, color: '#0F3D3E', weight: 2, fillColor: '#0F3D3E', fillOpacity: 0.14 }).addTo(layer);
  }
  if (state.pickup) {
    const icon = L.divIcon({ className: '', html: '<div class="yamu-pin" style="width:26px;height:26px;background:#10B981;">A</div>', iconSize: [26,26], iconAnchor: [13,13] });
    L.marker([state.pickup.latitude, state.pickup.longitude], { icon }).addTo(layer);
  }
  (state.stops || []).forEach((s, i) => {
    const icon = L.divIcon({ className: '', html: '<div class="yamu-pin" style="width:22px;height:22px;background:#E8A838;color:#0F3D3E;">'+(i+1)+'</div>', iconSize: [22,22], iconAnchor: [11,11] });
    L.marker([s.latitude, s.longitude], { icon }).addTo(layer);
  });
  if (state.dropoff) {
    const icon = L.divIcon({ className: '', html: '<div class="yamu-pin" style="width:26px;height:26px;background:#E11D48;border-radius:7px;">B</div>', iconSize: [26,26], iconAnchor: [13,13] });
    L.marker([state.dropoff.latitude, state.dropoff.longitude], { icon }).addTo(layer);
  }
  if (!state.driver && state.nearbyDrivers) {
    state.nearbyDrivers.forEach(d => {
      const icon = L.divIcon({ className: '', html: '<div class="yamu-car">Y</div>', iconSize: [22,22], iconAnchor: [11,11] });
      L.marker([d.latitude, d.longitude], { icon }).addTo(layer);
    });
  }
  if (state.driver) {
    const icon = L.divIcon({ className: '', html: '<div class="yamu-car" style="width:28px;height:28px;font-size:13px;">★</div>', iconSize: [28,28], iconAnchor: [14,14] });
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
    pickup, dropoff, driver, nearbyDrivers, stops, route, searching, follow, focus, fitRoute,
  }), [pickup, dropoff, driver, nearbyDrivers, stops, route, searching, follow, focus, fitRoute]);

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
      <View pointerEvents="none" style={{ position: 'absolute', bottom: 28, right: 10, backgroundColor: 'rgba(15,61,62,0.88)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99 }}>
        <Text style={{ color: 'white', fontSize: 10, fontFamily: 'PlusJakartaSans_700Bold' }}>OpenMap · OSM</Text>
      </View>
    </View>
  );
}
