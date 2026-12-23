# Two colour themes: Shrine Vermilion and Kyoto Moss

Jan, 23 Dec 2026, with two pictures of colour palettes: "create 2 new themes for me, each one of them with the color
templates of the 2 attached pictures. These should be additional themes. Focus properly so the accent colors are correct
and it looks like a proper professional high-end fintech app."

| | page | card | accent | second | quiet text | the picture's five |
|---|---|---|---|---|---|---|
| Shrine Vermilion | `#121010` | `#1C1A1A` | `#D85510` | `#802A19` | `#A5AAAF` | `#1C1A1A #802A19 #585556 #D85510 #A5AAAF` |
| Kyoto Moss | `#E7E5DE` | `#F8F7F2` | `#475838` | `#8F904A` | `#475044` | `#05120F #475838 #8F904A #C4C4A9 #E7E5DE` |

All five colours of each picture are used exactly as given. Shrine is dark, like the picture's own card.

**Moss is light.** It was dark too when it shipped. The same day Jan sent a screenshot of it: dark did not look nice,
"convert it into a type of lighter theme, but still with the same colors." So the picture's cream is the page, its near-black the text, its sage the edges, its deep moss the buttons,
and its olive the graph's line and the logo. Anyone who had picked Moss gets the light one without doing anything.

## Rules

1. **A colour theme is Dark or Light with its own colours laid over it.** `<html>` keeps `data-theme="dark"` (Shrine) or
   `"light"` (Moss) and gains `data-palette="shrine"`. So every rule for dark or light keeps working, and a theme is one
   block of tokens in styles.css ("Colour themes"). Stored as `pb.theme.v2` = `"shrine"` / `"moss"`; a value the app
   does not know is Dark.
2. **Light and Dark did not change by a pixel** when the themes came (11 screens in each, compared before and after). Roles that had been the same
   colour in both got a name of their own first: `--accent-ink` (the accent as text), `--on-accent` (text on it),
   `--accent-2`, `--fill-up` / `--fill-down` (the day chips), `--menu`, `--logo-1..3`.
3. **The accent never looks like money made or lost.** Vermilion sits close to a red and moss close to a green. So
   Shrine's loss is a cool rose and its warning a gold; Moss's gain is a vivid jade, its loss a crimson and its warning a brown.
4. **The accent as a fill and as text are two colours.** The picture's vermilion is right on a button and too dark for
   small text, so text uses the same hue, lighter. In Moss it is the other way round: olive is right as a line and too
   pale to read on cream, so text uses it darker (`#66651C`).
5. White on vermilion is 4.0:1, under the 4.5 asked of small text. Kept, because the exact colour was the request, and
   Dark's blue button is 3.7. Moss's buttons have cream text (6.1:1).
6. Drawn by script, so in `APP_THEMES` (pb-content.js) and not in the CSS: the Allocation donut (both scales; "Indigo" is
   called Vermilion or Moss there) and the heatmap's tiles.
7. The home-screen icon is a separate setting and stays indigo.
8. **The strip behind the clock is the page's own colour**, and `bar` (`APP_THEMES`, `THEME_BAR` in index.html) is too. It was
   moss green in Moss for a few hours, on the guess that iOS takes it from `theme-color` and keeps its clock white. Jan's
   next screenshot showed neither is true: see "Fixed on the way" in `2026-12-23-modern-style-design.md`.
9. The shapes are a choice of their own, Modern or Classic, with any theme: same file. A theme brings the band behind the total
   for it (`--band`, `--band-up`, `--band-down`) and the colour of the graph's line (`--graph`).

## Adding another theme

Its block in styles.css; a row in `APP_THEMES`; its `bar` in `THEME_BAR`, its name in the `href.replace` and, if it is a light
one, in `LIGHT_THEMES`, all in index.html; its colour in `THEMES` in `tools/build-splash.mjs`, then run that; the deploy's file check in `static.yml`.
`themes.test.mjs` fails until all of them agree, and measures contrast and colour distance.
