# Ut på tur

Plan your next walk around the weather and the light. Ut på tur ranks up to three distinct times each day using hourly forecasts from MET Norway. Every suggestion covers the full duration of your walk and shows the likely weather and what to bring.

- Choose a Norwegian city or use your device’s location.
- Open the walk-type selector to customize duration, available hours, weather preferences, and weekly goals.
- See sunrise, sunset, and light changes during the walk.
- Pick a day from the seven-day forecast, swipe between suggested walks, and expand the detailed forecast when needed. Suggested walks require hourly coverage.
- Set a weekly target per walk type and log completed walks directly in the app.
- Install the PWA from a supported browser. The app shell and last forecast for the selected location are available offline. Saved forecasts carry a timestamp.
- Available in French, English, and Norwegian Bokmål.

## Run locally

With Node.js 22 or later, run `npm test` and `npm run dev`. Open [localhost:3000](http://localhost:3000). No packages or API key are required.

## Deployment

Import the GitHub repository into Vercel. The static files live in `public/` and `api/weather.js` runs as a Node.js function.

## Project notes

- `public/forecast.js` contains the recommendation algorithm and solar calculation. MET Norway's hourly precipitation is evaluated for every overlapping hour without assuming when within that hour the rain occurs. Windows with incomplete hourly coverage are excluded.
- Solar altitude is calculated at the selected coordinates. Daylight transitions use −0.833° for the apparent horizon and −6° for civil twilight. Times are estimates for an unobstructed horizon. GPS mode uses the device’s time zone. City presets use Europe/Oslo.
- `public/weather-trend.js` groups hourly and six-hour MET forecast periods by local date. Daily conditions group periods by their start date.
- `public/i18n.js` keeps UI strings together. Update all three locale entries when adding a key.
- Preferences and completed walks are stored on-device. Forecast requests send only latitude and longitude rounded to three decimal places. The weather proxy identifies itself to MET Norway and follows the upstream forecast expiry.
- Bump the service worker cache version when changing cached files.
- Frequency is a weekly completion target. The app supplies forecasts on demand and does not send background reminders.

Weather data by [MET Norway](https://www.met.no/), from the [Locationforecast API](https://api.met.no/weatherapi/locationforecast/2.0/documentation).
