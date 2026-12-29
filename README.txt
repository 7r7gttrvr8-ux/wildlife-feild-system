WILDLIFE FIELD SYSTEM — OFFLINE STARTER

WHAT THIS BUILD DOES
- Installs as a web app when hosted over HTTPS.
- Caches the app shell using a service worker.
- Saves observations and up to five photos per record in IndexedDB.
- Searches records saved on this device.
- Exports a JSON backup.

WHAT IT DOES NOT DO YET
- It does not synchronise to Google Drive.
- It does not identify species with AI.
- It does not yet include a map pin or Mac research dashboard.

IMPORTANT
This is the first working offline foundation. Do not treat browser storage as your only permanent backup. Export backups and, in the next stage, we will add Google Drive synchronisation.

HOSTING
GitHub Pages can host the static app files over HTTPS. The repository/site source is public on GitHub Free, so do not put sightings, photographs, personal information, Apps Script secrets, or private data in the repository. Only put the app's source code there.

After publishing, open the HTTPS site in Safari while online once. Test saving a record, then switch to Airplane Mode and reopen the installed app. On iPad Safari, use Share > Add to Home Screen.

The app must be served from HTTPS for service workers to work.


MAP FEATURE UPDATE
- A record can store latitude and longitude.
- When online, tap the map in the new-record form to set a pin.
- The Discovery Map plots saved pins from the user's own records.
- Coordinate values are saved locally and remain in the record offline.
- The OpenStreetMap basemap and Leaflet library are loaded online. The map background itself is not an offline map in this starter build. Offline, enter coordinates manually; saved coordinates are retained and can be opened on a map when online again.
- OpenStreetMap tile usage is subject to its tile usage policy. Do not bulk-download or prefetch tiles.
