# OrbitTrack — Live ISS Tracker

Mission-control plotting table for the International Space Station (NORAD 25544).

**Live:** https://siddhesh3586.github.io/orbit-track-live/

## Features
- Real live ISS position, altitude, speed, footprint and daylight/eclipsed state from the [wheretheiss.at](https://wheretheiss.at) API, refreshed every 5 seconds
- Dotted world map on canvas with graticule, orbit path, footprint ellipse and signal pulse
- **Orbit time-rail** — drag to scrub the station ±50 minutes along its real orbit
- Base station presets (Panvel, Mumbai, Pune, Delhi, Bengaluru) + browser geolocation
- Live distance, compass bearing needle and elevation above your horizon
- **Next-pass scan** — checks the next 3 hours of orbit and reports the closest approach over your base
- Sighting log ("Maine dekha!") saved in localStorage, copyable summary
- Honest offline handling: last real fix is labelled, never fake numbers
- GSAP motion layer (no-op on reduced motion / CDN failure), mobile-first, no build step

Built by Siddhesh Mahadik as part of the 100 live projects series.
