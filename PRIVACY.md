# Privacy policy – Pull from the Cloud calculator

_Last updated: December 10, 2026_

Pull from the Cloud calculator (the Chrome extension and the Windows desktop app) is a calculator. It does not collect, sell or share personal data. It has no accounts, analytics, ads or tracking.

## What is stored

- **Your settings**: the "My location" place you saved, its time zone, the wait threshold and the last US state you selected.
- **Where they are stored**: in the extension, Chrome's own extension storage (`chrome.storage.sync`), which Chrome may sync between your own signed-in browsers. In the desktop app, `%APPDATA%\PullCloud\settings.json` on your PC.
- The developer never receives these settings.

## What is sent over the internet

Only when a place is not in the built-in list, the name you typed is sent to the free [Open-Meteo Geocoding API](https://open-meteo.com/en/docs/geocoding-api) to look up its time zone. That covers a US city in a state with several time zones, or a "My location" town. The request contains only that place name. Open-Meteo's own privacy policy applies to it: https://open-meteo.com/en/terms#privacy

Incident dates and times, results and all other input stay in your browser or on your PC.

## Contact

Questions: open an issue at https://github.com/edinkevilj87/PullCloud/issues
