---
name: Rockfolio
description: A climbing atlas that pairs terrain with video from the crag.
colors:
  accent: "#ed5122"
  active: "#c73b14"
  count: "#d43e10"
  stars: "#f7a916"
  land: "#f3efdf"
  wood: "#a7c99a"
  water: "#a9d7e6"
  ink: "#21231f"
  muted: "#686c66"
  line: "#e6e7e2"
  paper: "#ffffff"
  field: "#f6f7f4"
  grade: "#eff0ec"
typography:
  headline: {fontFamily: "Manrope Variable, sans-serif", fontSize: "28px", fontWeight: 800, lineHeight: 1.17, letterSpacing: "-0.03em"}
  summary: {fontFamily: "Manrope Variable, sans-serif", fontSize: "21px", fontWeight: 800, letterSpacing: "-0.035em"}
  title: {fontFamily: "Manrope Variable, sans-serif", fontSize: "17px", fontWeight: 800, lineHeight: 1.28, letterSpacing: "-0.025em"}
  body: {fontFamily: "DM Sans Variable, sans-serif", fontSize: "15px", fontWeight: 400, lineHeight: 1.25}
  action: {fontFamily: "DM Sans Variable, sans-serif", fontSize: "14px", fontWeight: 650, lineHeight: 1.25}
  label: {fontFamily: "DM Sans Variable, sans-serif", fontSize: "13px", fontWeight: 750, lineHeight: 1.25}
rounded:
  grade: "6px"
  action: "9px"
  frame: "10px"
  field: "12px"
  dialog: "18px"
  circle: "50%"
spacing:
  icon: "8px"
  tools: "12px"
  row: "16px"
  inset: "24px"
components:
  primary: {backgroundColor: "{colors.ink}", textColor: "{colors.paper}", typography: "{typography.action}", rounded: "{rounded.action}", minHeight: "44px", padding: "0 12px"}
  secondary: {backgroundColor: "{colors.field}", textColor: "{colors.ink}", typography: "{typography.action}", rounded: "{rounded.action}", minHeight: "44px", padding: "0 12px"}
  tertiary: {textColor: "{colors.ink}", typography: "{typography.action}", rounded: "{rounded.action}", minHeight: "44px", padding: "0 12px"}
  save: {backgroundColor: "{colors.ink}", textColor: "{colors.paper}", typography: "{typography.action}", rounded: "{rounded.action}", padding: "10px"}
  copy: {backgroundColor: "#f1f2ee", textColor: "{colors.ink}", typography: "{typography.action}", rounded: "{rounded.action}", padding: "10px"}
  random: {typography: "{typography.action}", rounded: "{rounded.frame}", height: "39px", padding: "0 14px"}
  filter: {rounded: "{rounded.action}", padding: "0 11px"}
  search: {backgroundColor: "{colors.field}", textColor: "{colors.ink}", typography: "{typography.body}", rounded: "{rounded.field}", height: "48px", padding: "0 13px"}
  navigation: {backgroundColor: "{colors.paper}", height: "72px"}
  grade: {backgroundColor: "{colors.grade}", textColor: "#363b33", typography: "{typography.label}", rounded: "{rounded.grade}", padding: "3px 8px"}
  result: {textColor: "{colors.ink}", padding: "17px 25px 17px 0"}
  pin: {backgroundColor: "{colors.paper}", rounded: "{rounded.circle}", padding: "3px"}
  map-tool: {backgroundColor: "{colors.paper}", rounded: "{rounded.frame}", typography: "{typography.action}", height: "42px", padding: "0 14px"}
---

# Design System: Rockfolio

## Overview

**Creative North Star: "A working climbing atlas"**

The white index gives climbers a quick way to compare grades and locations. Shaded terrain gives those names a place.

The same frame from the channel appears in the index and on the map. Keep the climber visible in both crops so people can recognize a climb as they move between views.

**Key Characteristics:**
- Fine rules between results
- Circular photographs over relief
- Gold ratings beside neutral grades

## Colors

Vermilion marks active controls and pin rims. Use its darker shades for active text and count badges. Keep warm black titles and muted locations on white. Layer dusty green cover over parchment land with blue water.

**The Rating Rule.** Reserve gold for the channel’s ratings, with a brown outline on stars so that they can be counted against white. Show zero as “No stars” and label a Classic explicitly.

## Typography

Use tightly spaced Manrope for the wordmark, result count and climb names. Use DM Sans for controls and metadata, with tabular numerals for durations. Give Noto Sans place names a light halo over terrain and a dark halo over satellite imagery.

## Layout

The index takes 31% of the viewport, bounded between 394 and 478 px. At 1020 px it narrows to 370 px. The map fills the remaining space. Keep search and filters above the scrolling results.

At 780 px and below, the index becomes an expandable sheet below the map. At 650 px and below, navigation labels sit under their icons and video details stack below the player.

## Elevation & Depth

Separate flat rows with fine rules. Soft shadows lift pins, labels and controls above relief. A dark backdrop isolates the video dialog.

## Shapes

Crop results to gently rounded rectangles and pins to circles with a white rim. Keep grade corners tighter than thumbnail corners.

## Components

- Give the main action an ink fill. Use a field fill for secondary actions and leave related tools unfilled. In the area guide, pair 18px icons with compact labels for the shortlist and group actions.
- Keep the shortlist and map return controls below the scrolling index. Use a fine rule above them and leave room for the phone’s safe area.
- Keep search, filters and the count to one row each. Show the open place as a chip inside the search field and **Clear** beside the filters, so that the list never moves down when one is chosen.
- On an area card, the name leads, then what there is to climb, then the season and weekend. A drier area nearby is a plain note under it.
- Underline the current page. Tint applied filters peach and mark selected options with a check.
- Keep the bookmark separate from playback. Let the title wrap above location, grade and rating.
- Highlight the matching pin when a result is hovered. Enlarge the focused pin and invert its label. Draw a leader when a pin moves away from its location. Give the pin of climbs without an exact spot a dashed rim.
- Mark parking, trailheads, camps, toilets and water with small warm-gray signs and a white symbol, so that they never compete with the photographs. Draw trails thin and brown, under the map’s own roads.
- Join climbs in walking order with a dotted vermilion line on a pale edge, below the pins. It follows mapped trails.
- Draw the grade filter as a bar for each grade. Fill the chosen range with vermilion and repeat it in words above the bars.
- Mark the visitor's position and any notable chance of rain in blue, so neither reads as a climb or a rating.
- Show what is kept on the device in muted ink with a download arrow.
- A note is a plain field that is always open and saves as it is typed. It has no heading, button or save step.
- Mark a saved climb with a filled vermilion bookmark.
- List the climbs inside a longer video as start time, name and grade. Shade the current one and leave out photographs, since they would all be the same.
- Put the climbs nearby under a wide video. Without any, and beside a tall one, center the video on black.
- Show the climb’s photograph in the frame until the player draws its own.
- Keep Previous and Next in reach when the video details scroll.
- Suppress CSS transitions and the dialog entrance when reduced motion is requested.

## Do's and Don'ts

- Do keep a searchable text route to the climbs shown on the map.
- Do identify approximate areas and missing locations in video details.
- Don't use a generic landscape in place of a climb’s video frame.
- Don't rely on color alone to indicate selection.
