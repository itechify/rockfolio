# Rockfolio

[Explore Rockfolio](https://itechify.github.io/rockfolio/) · [Compare beta](https://itechify.github.io/rockfolio/#compare) · [Jared Sartini’s map](https://itechify.github.io/rockfolio/?channel=jaredsartini)

An interactive climbing atlas for [Beta by J](https://www.youtube.com/@BetaByJ) and [Jared Sartini](https://www.youtube.com/@jaredsartini). Use the channel menu in the header to switch. The default is Beta by J. Append `?channel=jaredsartini` to open Jared’s collection directly. Explore the terrain or satellite map, narrow the results by grade, type or star rating, and open an embedded YouTube video. The map starts in the Southwest. The region menu adapts to each channel. On matching climbs, the video player links directly to the other channel’s beta.

## Compare two sends

Open `#compare` for matching climbs. The left frame (top on phones) belongs to the active channel, which also supplies the list grades, ratings, and bookmarks. Each player has its own grade and links back to its original video. Use the split rectangle beside a result to compare it directly.

Play both videos or use their individual controls. Scrub each to a move, choose **Set starts**, then use **Replay** to study it at full or reduced speed. Copy link includes the two start times in seconds. Try `#compare/JevxefOyzNc/4/10` on Beta by J for the MF Doom Memorial Problem. Both players start muted and use the YouTube IFrame API for joint controls. A one-time correction limits differences in initial buffering. Streaming, ads and device restrictions can still affect timing or simultaneous playback.

## Find and plan

- **Grade** shows how many climbs each grade has under the other filters. Choose one grade, or two for a range. Search reads `v3` and `v3-5` as grades and suggests a spelling when nothing matches. Nicknames such as `jtree` and `hp40` find their area. A search stays inside the place you have open and offers **Search everywhere** when that has no match.
- An area, or a search without a match, shows how many climbs the other channel has and opens them with the same filters. Grade, rating and type stay set between **Explore**, **Areas** and the two channels.
- The page, filters, sort and place are kept in the address, apart from **Nearest**. Each page remembers its own order. Reload, bookmark or share it, and use Back to return to the previous place. For example, `?area=Bishop&grade=V3-V5&rating=4`.
- **Nearest** sorts by distance from you, and the target button shows you on the map, close enough to see the boulders if any are near. Climbs with only an approximate position follow the located ones in their area and show no distance from up close. Your position is requested when you use either control and stays in the open tab.
- **Walking order** lists one place, or your saves, boulder by boulder, each followed by one close to it, and draws the way on the map. Headings name each sector on the way, and each climb says how far it is from the last. In one area it starts where you are once you get there, or else at the mapped parking that makes the shortest day. Distances are straight lines and ignore terrain and trails, so the walk is longer. Anything over 2.5 km counts as a drive, unless walking on is hardly longer than from the next parking. Each drive names that parking and has a dashed gray line on the map. An area with saved climbs you haven’t sent links straight to them in this order. Climbs without a position of their own come last. Within one area, the list names each climb's boulder.
- **Areas** adds a weekend forecast and a **Driest weekend** order. Opening one area shows its next seven days. Forecasts come from [Open-Meteo](https://open-meteo.com/) for the area's center and elevation, and are requested only in those two places. They refresh when you return to the app after an hour. An open area gives today’s sunrise and sunset, worked out on the device for a flat horizon ([src/sun.ts](src/sun.ts)). With a forecast, it also says how much rain or snow fell in the last three days. On sandstone, which breaks when wet, it adds a warning, and the area’s card says **Recent rain**. The advice to wait 72 hours is the [Bureau of Land Management’s](https://www.blm.gov/sites/default/files/docs/2026-01/RRCKeystone_Jan2026.pdf) for Red Rock. Both also show the months with mild, mostly dry days, and **In season** puts areas that suit the current month first. With climbs saved, each area counts those you haven’t sent, and **Most to do** orders by them. An open area lists a typical year month by month, who manages the land, and a pass, permit or closure to know about.
- The video panel lists other filmed climbs within half a mile. It compares guide and creator coordinates only, never area centers. Choose the location to see the climb on the map among the rest of its area.
- Mark climbs as sent from the video or the Saved page, which then splits into **To do** and **Sent**. Each mark gets the day’s date, which you can change or clear in the video window. Taking the mark off removes it. Once there are dates, **Last sent** orders the Saved page by them. Removing a climb from Saved keeps its sent mark and date in case you save it again.
- Write a note in the video window. It saves the climb, shows under its name on the Saved page, and can be searched there. Notes stay on your device. The GPX file of your saved climbs includes them.
- **Saved** can share the list as a link. **Export** downloads it as GPX waypoints for a GPS app, or as an Excel workbook with dates, notes and links, which other spreadsheet apps open too ([src/sheet.ts](src/sheet.ts)). Single areas download as GPX too. Approximate positions are labeled in the file. A shared list opens separately from your own saves.
- **Other device** makes a link with all your saves, which ones you sent and when, and your notes. Open it elsewhere, or choose **Paste a link** there, and then **Save all**. The app on an iPhone’s Home Screen needs the second way, because links open in Safari, which keeps separate saves. It adds to what is there and removes nothing. If both devices have a note on a climb, it keeps both. Where both have a date, this device’s stays. Notes and dates follow a `#` in the address, so they are never sent to a server. Long lists do too, because servers refuse very long addresses. Anyone with the link can see everything in it, so use **Share** for other people.
- Safari, and every browser on an iPhone, [deletes what a site stored](https://webkit.org/tracking-prevention/) after seven days without a tap on it. The Saved page says so there and offers a backup link. Apps on the Home Screen are spared.
- **Repeat last 5 s** plays the last move again until you press it once more or skip elsewhere, and **Half speed** slows it down. YouTube's player script is only requested when one of them is used.
- Longer videos list the climbs inside them under **In this video**. Each one has its own entry, location and link, and starts at its moment in the video.

## Offline and link previews

The published site can be installed. The first visit stores the app and the whole catalog for use without a signal. Photographs, trails and parts of the map you view from then on are kept too, up to a limit that drops the oldest. Full photographs of your latest 100 saved climbs are stored ahead of time, unless the device is set to save data.

**Keep offline** inside an area stores all of its photographs, the terrain around its climbs, and the roads, trails, parking and camps there, so that nothing browsed later can push them out ([src/offline.ts](src/offline.ts)). The rest of the map, such as woods and water, is kept where you have looked at it, because [OpenFreeMap](https://openfreemap.org/tos/) only allows offline downloads from apps that can send their own User-Agent, and a web page can't. The last forecast stays readable for four days and says when it was updated. When a signal is too weak to answer within a few seconds, the stored copy opens instead.

Videos and satellite imagery need a connection. [src/sw.js](src/sw.js) holds the caching rules, and any change to the built files replaces the stored copy.

Every climb has a page at `climb/<id>/`, every comparison at `compare/<id>/` and every mapped area at `area/<channel>/<name>/`. Each is the app itself with its own title, description and photograph for messages and search engines. It shows the photograph and name while the app loads, then opens in place. **Copy link** uses these addresses, and comparisons keep marked starts. List entries link to them, so they open in a new tab. The build writes them from [scripts/site.ts](scripts/site.ts), along with `sitemap.xml`. Absolute addresses come from `homepage` in `package.json`. Set `SITE_URL` when publishing somewhere else.

Search engines can follow the links, but submitting `sitemap.xml` in [Google Search Console](https://search.google.com/search-console) helps them find every page.

A link to one video loads that video first. The list, the map and the offline copy follow once it is ready or closed.

The build also makes a smaller copy of each photograph for lists and pins, which cuts the first visit's photographs by more than half. Development serves the originals.

## Explore terrain

Hover or keyboard-focus a desktop pin for a preview. Close up, or with a single area open, a pin takes the name of the boulder its climbs share, or of the sector that holds at least two-thirds of those with a known one. “The Beach +5” covers five more sectors. Climbs without an exact spot share a dashed pin at the center of their area. Areas includes the V-grade range and Classic count for the current results. Pan or zoom and choose **Search this area** to replace the location filter with a snapshot of the current map, keeping the other filters. The optional **3D** view uses Mapzen elevation at 1.35× vertical exaggeration and allows rotation on both terrain and satellite layers. Map positions are for discovery and can represent entire areas.

## Publishing

Pushes to `master` run the tests and build on Node 24. GitHub Actions publishes the generated `dist/` directory to GitHub Pages after both steps pass. You can also run **Publish Rockfolio** manually from the Actions tab.

## Run locally

Use Node 24 or newer and npm.

```sh
npm ci
npm run dev
```

Run `npm run build` for a static site in `dist/`. Serve the folder over HTTP or HTTPS so YouTube receives a referrer. Links require no server rewrites. Saves live in browser storage on the current device, separately for each channel. Links include the channel selection and a stable climb ID. Some videos have multiple entries and use a suffix such as `~2` for the second climb.

Run `npm test` for parsing, filters, map grouping and forecasts. For browser checks, install Chromium with `npx playwright install chromium` and run `npm run test:browser`. It covers the main journeys, then lost downloads, slow positions, old tabs and keyboard focus ([scripts/faults.mjs](scripts/faults.mjs)), and then builds the site and tests it offline. Set `CHROMIUM_PATH` to use an existing system binary.

## Catalog and locations

### Beta by J

The December 15, 2026 snapshot has 135 climb videos from 136 uploads. It excludes the failed mantle clip. 117 entries have coordinates for the associated boulder, crag or guide area. Another 13 use approximate local centers. Five MoonBoard benchmarks have no known location and remain in the index. These coordinates are for discovery. They do not establish the exact line, access, or a safe approach.

- Public YouTube titles supply the names, grades and ratings. 🌟 sorts above three stars. Titles without a star fall under No stars. Dates reflect upload dates. Featured order opens with an editorial selection, then goes by rating and puts climbs with a known grade and position before the rest. The original title is stored with each record.
- [scripts/videos.json](scripts/videos.json) contains IDs, metadata and guide links. The local thumbnails are YouTube frames for those IDs. Guide links came from the video descriptions and name/grade/area searches. The linked Mountain Project route's parent boulder or sector supplied coordinates when route coordinates disagreed. Points are longitude then latitude.
- [src/catalog.ts](src/catalog.ts) defines channel details, parsing, regional groups, photo crops and area centers. Bear Ridge is an estimated location from the channel's San Diego playlist and the [named ridge](https://mapcarta.com/22999518). [Sintra](https://www.madboulder.org/sintra) and [Humber Park](https://www.mountainproject.com/area/106711711/humber-park) use area centers.
- Maps use MapLibre with OpenFreeMap, OpenStreetMap, Mapzen terrain and Esri World Imagery. Tiles and videos require an internet connection and WebGL 2 for map rendering. Browse and search the catalog even if a map service is unavailable.

### Jared Sartini

The December 15, 2026 import checked 1,108 uploads and included 1,104 climbing videos and Shorts. It omits Duck Pass Loop, Scenes From Mt. Whitney and two Tramway scenery videos. The index has 1,264 entries across 60 mapped areas. A named climb gets its own entry when a title clearly separates problems. Another 130 entries are climbs inside 28 longer videos, taken from the times listed in their descriptions. Unnamed, generic and uncertain lines stay part of the session, and sessions without listed times are one entry. Alternate takes keep their own videos. The entries are not a count of distinct ascents.

- [scripts/jared.json](scripts/jared.json) follows the public YouTube uploads playlist order. Each video's optional `details` array corresponds to the parts returned by [src/jared.ts](src/jared.ts). Keep the order stable when correcting the parser. A session's `chapters` hold the climbs inside it with their start in seconds. Links number them in order after the parts, so inserting one changes the links of those that follow.
- An asterisk is one star and four mark a Classic. A missing score is Unrated. All titles were checked. YouTube rate-limited individual watch pages after 390 descriptions. Eleven explicit ratings from the descriptions were manually added where the title had none. Ratings outside the supported scale, ambiguous scores and guidebook ratings are excluded.
- `src/climate.json` holds a typical year for each area from Open-Meteo's daily records for 2015 to 2024. `node scripts/climate.mjs` adds areas that are missing. A month counts as in season when its average high is 48 to 78 °F and at most 45% of its days are wet ([src/season.ts](src/season.ts)). Altitude and sun still make a difference between boulders.
- `public/trails/` holds the roads, trails, parking, trailheads, camps, toilets and water near the climbs of each area, from OpenStreetMap. The map draws them inside an open or kept area ([src/ground.ts](src/ground.ts)), a sign opens its name and directions, and they stand in for its roads without a signal. `src/parking.json` lists the parking alone, for the directions link beside a video and the start of a walk. The link gives the closest within 2.5 km in a straight line, so the walk can be longer. `src/starts.json` adds fourteen places found by hand on December 16, 2026, from park, climbing coalition and OpenStreetMap pages, and reaches 5 km. At Moe’s Valley they replace a lot that closed. At the tramway it parks at the bottom and starts walking at the top. Blair Valley, Jupiter Boulders and McCain Valley have no known parking. To refresh both, install the [pmtiles command](https://docs.protomaps.com/pmtiles/cli) and run `node scripts/trails.mjs`.
- `rock` beside an area’s center in [src/catalog.ts](src/catalog.ts) is the stone people climb there. Each was found on a page about the place on December 16, 2026. Seven areas had none and say nothing. A search for “sandstone” or “granite” finds them.
- `src/access.json` names the land manager where the coordinates and an official page agree, checked on December 15, 2026. `need` restates one standing requirement from that page. It is not a complete list of rules, so follow the link before a trip. Two private parks, Horse Pens 40 and Stone Fort, link to the Southeastern Climbers Coalition. Other areas with private, mixed or unclear ownership are left out.
- 964 entries have boulder, crag, sector or creator coordinates. Sources include [OpenBeta](https://openbeta.io/), [Mountain Project](https://www.mountainproject.com/), and Jared's video descriptions. Guide matching used normalized names within the relevant area. Respellings were matched by hand and keep the guide's version in `aka`, so a search finds either. Title grades take precedence and the player names the source of any other grade, including Beta by J's video of the same climb. The other 297 mapped entries use approximate area centers. They include a few whose guide coordinates fell far from every neighboring boulder, or covered a whole section of the guide. Where OpenBeta and Mountain Project disagreed about a boulder, the position among its neighbors was used. `near` links a guide page for the same boulder when a low start or variation has none of its own. `sector` names the part of an area, taken from either guide's hierarchy and shared with other climbs on the same boulder. A sector in the video title takes precedence. Two woodland sessions and a multi-area compilation have no single verified location.
- Cross-channel suggestions use the same Mountain Project route URL or matching climb names within an area. Articles, spacing and notes such as “(Two Betas)” are ignored, and Humber Park counts as Idyllwild. Variations such as left, right or sit remain separate climbs. The region filter, channel-specific bookmarks, shareable links and video IDs are covered by the browser tests.

## Refresh

With yt-dlp installed, run `npm run sync` for Beta by J or `npm run sync -- @jaredsartini` for Jared to check the selected channel and append newly recognized climbs and thumbnails. Existing records and manual corrections are preserved. Review the output for skipped titles, removed videos, guide links and missing areas. The output is Markdown and also names climbs with listed times, for a session's `chapters`. Put uploads that aren't climbs in `notClimbs` in [scripts/sync.mjs](scripts/sync.mjs). Add centers or verified points, then test and rebuild. Changes to existing titles need a manual edit.

**Check for new uploads** runs the same script for both channels every Monday. It tests and builds with whatever it finds, then opens a pull request with the notes above. It adds nothing more while that one is open. Nothing is published until you merge it. A run fails when an upload needs a person and there is nothing to propose, so GitHub emails you. You can also start it from the Actions tab. It relies on channel listings and the public feed, because YouTube refuses video pages to GitHub's servers. The feed covers each channel's latest 15 uploads, so run the script yourself after a busier week. GitHub pauses scheduled workflows after 60 days without activity in the repository.

For another channel, add its metadata and array to the catalog, implement a parser for its titles, and register its source in the refresh script. Review the locations, region menu and featured entries for the new channel.
