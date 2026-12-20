# yamu.taxi Rider

A mobile browser prototype for booking a standard cash taxi in Uva Province.

Read the [Rider product requirements](../RIDER_REQUIREMENTS.md) for the PickMe feature comparison, pilot priorities, and acceptance criteria.

Open `index.html` or serve this folder with `python3 -m http.server`. Choose Amaya's sample account and verify with **123456**. Select Ella Railway Station and review the fare. Add a pickup note, stop, or scheduled time under **Ride options**. Open **Demo controls** during a ride to progress the driver steps by yourself. Activity contains scheduled rides and trip history. Use **Account → Sign out** to return to the login screen.

All assets are bundled in this folder. The map, fare, OTP and driver actions use sample data. To share a demo trip with the Driver and Dispatch projects, serve all three folders on the same origin and use tabs in the same browser.


## Product design

The workspace’s `design-prototypes/` directory is the source for screens, SVGs,
colors and interaction motion. Update the prototype before changing a design.
Run `node design-prototypes/sync-assets.mjs` from the shared workspace when
updating its assets and commit the regenerated files with the app changes.
