const variant = process.env.APP_VARIANT ?? 'local';
const application = {
  local: { name: 'Yamu', id: 'taxi.yamu.rider.dev' },
  staging: { name: 'Yamu', id: 'taxi.yamu.rider.staging', api: 'https://api-staging.yamu.taxi' },
  production: { name: 'Yamu', id: 'taxi.yamu.rider', api: 'https://api.yamu.taxi' },
}[variant];

if (!application) throw new Error('Unknown Yamu app variant.');
if (application.api && process.env.EXPO_PUBLIC_API_URL !== application.api) {
  throw new Error('Yamu app variant and API URL must match.');
}

module.exports = {
  name: application.name,
  slug: 'yamu-rider',
  version: '0.1.0',
  plugins: ['expo-secure-store', ['expo-local-authentication', {
    faceIDPermission: 'Allow $(PRODUCT_NAME) to use Face ID to unlock your signed-in account.',
  }], ['expo-location', {
    locationWhenInUsePermission: 'Use your location to place your pickup pin.',
    locationAlwaysPermission: false, locationAlwaysAndWhenInUsePermission: false,
    isAndroidBackgroundLocationEnabled: false, isIosBackgroundLocationEnabled: false,
  }]],
  orientation: 'portrait',
  icon: './logo.png',
  scheme: application.id,
  android: { package: application.id },
  ios: { bundleIdentifier: application.id },
  owner: 'lotuspath',
  extra: { environment: variant, eas: { projectId: '9c66c8b9-3b44-4c83-a864-298151fad93c' } },
};
