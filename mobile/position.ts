import {firstFix} from './freshFix';
import { Platform } from 'react-native';
import Geolocation, { type GeolocationResponse } from '@react-native-community/geolocation';
import * as Location from 'expo-location';

// Expo requests foreground permission. Android's system GPS works on devices without Play Services.
export function currentPosition() {
  if (Platform.OS !== 'android') {
    return Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  }
  Geolocation.setRNConfiguration({ skipPermissionRequests: true, locationProvider: 'android' });
  return new Promise<GeolocationResponse>((resolve, reject) => {
    Geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true, maximumAge: 4000, timeout: 12000,
    });
  });
}

export function freshPosition(budget=2000){
  return firstFix(
    async()=> (await Location.getForegroundPermissionsAsync()).granted,
    [()=>Location.getLastKnownPositionAsync({maxAge:25000,requiredAccuracy:100}),currentPosition],
    budget,
  );
}
