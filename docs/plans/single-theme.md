# One theme

Relay has one theme, Light and Dark (or the system's, the default), set by three preferences: a colour (`seed`), the surfaces (`surfaces`: neutral, warm or tinted) and Clay on or off (`clay`). It replaced the fixed themes Graphite, Paper, Clay and Clay Dark, and the Accent preference (Indigo, Mint, Emerald). Tokens: `tokens.css` › Light and Dark, and Clay.

## Decisions

- **Graphite and Paper, from one colour.** With the default colour (`#5e6ad2`, Indigo) and neutral surfaces, every surface, line, text and accent token of Dark is within 2/255 of Graphite's, and Light's of Paper's (the dark accent's ink differs by 5 in one channel: it takes the colour's hue, Graphite's a few degrees off it). Shadows, scrims, glass and the menu's lit row are Graphite's and Paper's own values.
- **The colour is the accent as picked**, in both modes: a vivid yellow or a pale mint fills as itself. What sits on it (`--on-sel`, also the mark's ticket) is white up to lightness 0.68 and a dark shade of its hue past it, as Mint and Emerald had. Accent text on the page (`--sel-ink`, `--turn`) is the colour, or Paper's and Graphite's ink tone where the colour is too light (Light) or too dark (Dark) to read.
- **Surfaces**: `neutral` puts Paper's and Graphite's tones on Graphite's own cool grey (hue 286, their tiny chroma); statuses and identity colours are theirs exactly. `warm` puts them on Clay's cream (hue 80, 0.012 more chroma), whatever the colour. `tinted` moves the hue to the colour's and adds `--lean` (0.009) to every surface and text chroma; statuses take 12% of the colour, and types, epics and sources take it too, at one tone per mode.
- **Clay** is a shape, not a palette: Clay's radii (pills, rounder cards and fields), soft light and shade instead of hairlines (`--raised`, `--sunken`, `--well`, ...), surfaces close to one tone at Clay's lightnesses. The shade takes the surfaces' hue and an accent fill's shadow the accent's. Clay on, Warm and Mint (`#8ee3b9`; `#9fe8c4` in Dark) is the old Clay with the Mint accent: surfaces and text within 6/255 (the old text a shade lighter), the accent and its dark text the same; review stays violet where Mint turned it cyan-blue, and statuses are Paper's and Graphite's rather than Clay's own.
- **Old preferences move once** (`migrateTheme`, `main/features/app.ts`, before the preferences load): Graphite → Dark, Paper → Light, both neutral, without Clay; Clay → Light and Clay Dark → Dark, both warm with Clay, coloured `#0f5257` and `#4fb3a8`; a Mint or Emerald accent becomes the colour instead (Mint `#8ee3b9` light, `#9fe8c4` dark; Emerald `#2fc777`, `#3ddc84`); Dynamic → Light, Dynamic Dark → Dark, as they were. The `accent` preference is dropped.

## Open questions

- Should review (`--rev`) move off violet when the colour is violet or green, as Mint did?
- A pale colour's focus ring (`--sel`) is faint on white: give focus its own token (the ink, say)?
- Should tinted surfaces' strength (`--lean`) be a setting, or stay one value?
