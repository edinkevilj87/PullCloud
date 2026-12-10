# Chrome Web Store listing – copy & paste

Upload: `PullCloud-chrome-extension.zip` (from the GitHub release, or built locally – see README).

## Store listing tab

**Name** (from the manifest): Pull from the Cloud calculator

**Summary** (from the manifest, max 132 characters):
Can a US incident report be pulled from the cloud yet? Checks the 6-hour rule across all US time zones and daylight saving time.

**Description:**

```
Pull from the Cloud calculator tells support staff whether a US incident report can already be pulled from the cloud, and when.

A report can be pulled once 6 hours have passed since it was created. The creation time is shown in US local time, so the time-zone maths is easy to get wrong. The extension does it for you.

HOW IT WORKS
• Enter "Incident created on" as shown in the US system, or paste it (e.g. 11/26/2026 3:45 PM EST)
• Pick the US state. For states with several time zones, add the city.
• Get the result right away:
  – PULL AVAILABLE: 6+ hours have passed
  – WAIT: almost there, with the exact time you can pull, in your local time
  – NOT YET: still a lot of time left, with the time you can pull

FEATURES
• All US time zones, including Arizona (no DST), Hawaii, Alaska and Puerto Rico
• Daylight saving time handled automatically in the US and at your location
• Multi-zone states (Florida, Indiana, Tennessee, Texas, Kentucky, Michigan…) resolved by city, with a built-in city list and an online lookup for smaller towns
• No city? The safest (latest) possible pull time is used
• Spring-forward and fall-back nights handled safely
• Your own location anywhere in the world: type a city or country
• "Copy result" for ticket notes

PRIVACY
No accounts, no tracking, no analytics. Settings stay in Chrome's storage. Only a place name that is not in the built-in list is sent to the free Open-Meteo geocoding service to find its time zone.
```

**Category:** Productivity → Tools  (or "Workflow & Planning")
**Language:** English

**Graphic assets** (in this `store/` folder):
- Store icon: `icon-128.png` (128×128)
- Screenshot: `screenshot-1280x800.png` (1280×800)
- Small promo tile: `promo-small-440x280.png` (440×280)

## Privacy tab

**Single purpose:**
Calculates whether a US incident report can be pulled from the cloud: whether 6 hours have passed since its creation time (US local time), and at what time in the user's own time zone.

**Permission justification – `storage`:**
Saves the user's own settings (their location / time zone, the "wait" threshold and the last selected US state), so they do not have to re-enter them each time the popup opens.

**Host permissions:** none requested.

**Are you using remote code?** No. All JavaScript is included in the package.

**Data usage:**
- Tick **Location**. When a place is not in the built-in list, the typed city name is sent to the Open-Meteo geocoding API, only to look up its time zone.
- Do not tick anything else.
- Certify all three statements: not sold to third parties; not used or transferred for purposes unrelated to the single purpose; not used to determine creditworthiness or for lending.

**Privacy policy URL:**
https://github.com/edinkevilj87/PullCloud/blob/main/PRIVACY.md

## Distribution tab

**Visibility:** Unlisted (only people with the link can find and install it).
**Regions:** All regions.
