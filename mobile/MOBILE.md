# yamu.taxi mobile app

Use Node 24 and run `npm ci`, then `npm run typecheck`. Copy `.env.example` for local development. A physical device needs the API's local network address instead of 127.0.0.1. Run `npm start`.

For an internal Android APK, build the `staging` branch with the EAS `staging` profile. Link the Expo project and add the staging Supabase URL and publishable key to the Preview environment first. Keep a different Supabase project in the Production environment. Build the live app from `main` with the `production` profile. The app identities and API URLs are fixed by variant.

The first native flow uses pre-provisioned test accounts, the shared booking API and foreground refresh. Sign-in sessions stay in memory for this first slice. Realtime subscriptions, device GPS and push delivery are pending.
