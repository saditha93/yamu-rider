import { Image, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export function VehicleArt({
  code,
  imageUrl,
  width = 62,
  height = 42,
}: {
  code: string;
  imageUrl?: string | null;
  width?: number;
  height?: number;
}) {
  if (imageUrl && /^(https:\/\/|data:image\/)/i.test(imageUrl)) {
    return (
      <Image
        source={{ uri: imageUrl }}
        style={{ width, height, borderRadius: 10, backgroundColor: '#FBF8F3' }}
        resizeMode="cover"
      />
    );
  }

  const key = code.toLowerCase();
  if (key === 'tuk') {
    return (
      <View style={{ width, height, borderRadius: 10, backgroundColor: '#E6F4F1', alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={width - 4} height={height - 4} viewBox="0 0 64 42">
          <Path d="M10 30 L15 13 Q17 8 26 8 L45 8 Q51 8 53 16 L55 30 Z" fill="#0F766E" />
          <Rect x="19" y="12" width="13" height="9" rx="2" fill="#FBF8F3" />
          <Rect x="34" y="12" width="12" height="9" rx="2" fill="#E8A838" />
          <Rect x="11" y="25" width="43" height="4" rx="2" fill="#0A3A31" />
          <Circle cx="19" cy="32" r="5" fill="#172626" />
          <Circle cx="19" cy="32" r="2" fill="#FBF8F3" />
          <Circle cx="47" cy="32" r="5" fill="#172626" />
          <Circle cx="47" cy="32" r="2" fill="#FBF8F3" />
        </Svg>
      </View>
    );
  }

  if (key === 'xl' || key === 'van') {
    return (
      <View style={{ width, height, borderRadius: 10, backgroundColor: '#EEF2FF', alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={width - 4} height={height - 4} viewBox="0 0 64 42">
          <Path d="M7 30 L9 12 Q10 8 16 8 L48 8 Q55 8 57 17 L58 30 Z" fill="#6D28D9" />
          <Rect x="13" y="12" width="10" height="9" rx="2" fill="#FBF8F3" />
          <Rect x="26" y="12" width="10" height="9" rx="2" fill="#FBF8F3" />
          <Rect x="39" y="12" width="12" height="9" rx="2" fill="#FDE68A" />
          <Rect x="8" y="25" width="49" height="4" rx="2" fill="#4C1D95" />
          <Circle cx="18" cy="32" r="5" fill="#172626" />
          <Circle cx="18" cy="32" r="2" fill="#FBF8F3" />
          <Circle cx="47" cy="32" r="5" fill="#172626" />
          <Circle cx="47" cy="32" r="2" fill="#FBF8F3" />
        </Svg>
      </View>
    );
  }

  if (key === 'flex' || key === 'economy') {
    return (
      <View style={{ width, height, borderRadius: 10, backgroundColor: '#E0F2FE', alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={width - 4} height={height - 4} viewBox="0 0 64 42">
          <Path d="M10 29 L13 20 L20 12 L42 12 L50 20 L55 29 Z" fill="#0284C7" />
          <Path d="M21 15 L30 15 L30 20 L16 20 Z" fill="#FBF8F3" />
          <Path d="M32 15 L41 15 L47 20 L32 20 Z" fill="#FBF8F3" />
          <Rect x="11" y="25" width="43" height="3.5" rx="1.5" fill="#0369A1" />
          <Circle cx="19" cy="31" r="5" fill="#172626" />
          <Circle cx="19" cy="31" r="2" fill="#FBF8F3" />
          <Circle cx="46" cy="31" r="5" fill="#172626" />
          <Circle cx="46" cy="31" r="2" fill="#FBF8F3" />
        </Svg>
      </View>
    );
  }

  // Standard / Sedan default
  return (
    <View style={{ width, height, borderRadius: 10, backgroundColor: '#FEF3C7', alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={width - 4} height={height - 4} viewBox="0 0 64 42">
        <Path d="M7 29 L11 20 L20 11 L43 11 L52 20 L57 29 Z" fill="#0F3D3E" />
        <Path d="M21 14 L31 14 L31 20 L15 20 Z" fill="#FBF8F3" />
        <Path d="M33 14 L42 14 L49 20 L33 20 Z" fill="#FBF8F3" />
        <Rect x="8" y="25" width="48" height="3.5" rx="1.5" fill="#E8A838" />
        <Circle cx="18" cy="31" r="5" fill="#172626" />
        <Circle cx="18" cy="31" r="2" fill="#FBF8F3" />
        <Circle cx="47" cy="31" r="5" fill="#172626" />
        <Circle cx="47" cy="31" r="2" fill="#FBF8F3" />
      </Svg>
    </View>
  );
}
