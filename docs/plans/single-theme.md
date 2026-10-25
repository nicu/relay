# One theme

Relay will have one theme, set by three things: a colour, whether the surfaces stay neutral or lean to it, and Clay on or off; light, dark or the system's on top. The Dynamic themes are that theme today. Graphite, Paper, Clay and Clay Dark stay until the user has compared them and is happy with Dynamic; this is the plan for removing them then.

## Where it stands

- **Dynamic matches Graphite and Paper.** With the default colour (`#5e6ad2`, Indigo) and neutral surfaces, every surface, line, text and accent token of Dynamic Dark comes out within 2/255 of Graphite's, and Dynamic's of Paper's (the dark accent's ink differs by 5 in one channel: it takes the seed's hue, Graphite's a few degrees off it). Shadows, scrims, glass and the menu's lit row are Graphite's and Paper's own values.
- **The colour** (`seed`) is the accent as picked, in both modes: a vivid yellow or a pale mint fills as itself. What sits on it (`--on-sel`, also the mark's ticket) is white up to lightness 0.68 and a dark shade of its hue past it, as Mint and Emerald had. Accent text on the page (`--sel-ink`, `--turn`) is the colour, or Paper's and Graphite's ink tone where the colour is too light (light mode) or too dark (dark mode) to read. A pale colour's focus ring (`--sel`) is faint on white, as Paper Mint's was.
- **Surfaces** (`surfaces`): `neutral` puts Graphite's and Paper's tones on Graphite's own cool grey (hue 286, their tiny chroma); statuses and identity colours are Graphite's and Paper's exactly. `warm` puts them on Clay's cream (hue 80, chroma 0.012 more), whatever the colour. `tinted` moves the hue to the seed's and adds `--lean` (0.009) to every surface and text chroma; statuses take 12% of the seed, and types, epics and sources take it too at one tone per mode.
- **Clay** (`clay`): Clay's radii (pills, rounder cards and fields), its soft light-and-shade instead of hairlines (`--raised`, `--sunken`, `--well`, ...), and surfaces close to one tone at Clay's lightnesses. The shade takes the surfaces' hue and an accent fill's shadow the accent's. It does not bring Clay's cream or teal by itself: with neutral surfaces it is a grey Clay. Clay on, Warm surfaces and Mint (`#8ee3b9`, `#9fe8c4` in dark) is the old Clay with the Mint accent: surfaces and text within 6/255 (Clay's text a shade lighter), the accent and its dark text the same; review stays violet where Mint turned it cyan-blue, and statuses are Paper's and Graphite's rather than Clay's own.
- The fixed themes' Accent (Indigo, Mint, Emerald) no longer reaches the Dynamic themes.

## Removing the fixed themes

1. **Preferences.** `ThemePreference` (`shared/window-frame.ts`) becomes `system | light | dark`. Read old values once (`normalizePreferences` and the `app.theme` store's reader): `graphite` → `dark`, `paper` → `light`, `clay` → `light` with `clay: true`, `surfaces: 'warm'`, `seed: '#0f5257'`; `clay-dark` → `dark` with `clay: true`, `surfaces: 'warm'`, `seed: '#4fb3a8'` (with Mint or Emerald, their colour instead); `dynamic` → `light`, `dynamic-dark` → `dark`. The `accent` preference goes; if the theme was a fixed one, its accent becomes the seed (Indigo `#5e6ad2`, Mint `#9fe8c4`, Emerald `#3ddc84`).
2. **System.** `useResolvedTheme` resolves `system` to light or dark from `prefers-color-scheme`, as now, and `data-theme` takes `light` / `dark`.
3. **Tokens.** The Dynamic blocks become the theme blocks (`:root[data-theme='light']`, `:root[data-theme='dark']`, the Clay ones under `[data-clay='on']`). Delete the Graphite, Paper, Clay and Clay Dark blocks, the Accents section (`data-accent`), the fixed themes' preview tokens (`--preview-graphite-*`, `-paper-*`, `-clay-*`, `-clay-dark-*`), and the selectors that list them (Settings' scrim and shadows, the Clay radii). `--surface-seed`, `--lean` and `--seed-mix` stay on `:root`.
4. **Settings.** Appearance › Theme becomes System / Light / Dark (the theme cards drawn from the theme's own tokens), then Colour, Surfaces and Clay; the Dynamic theme group and the Accent row go. `DYNAMIC_PREFS` and the switch to Dynamic in `SettingsRowContainer` go.
5. **Commands and menus.** `app.setTheme`'s palette entries (`shared/commands.ts`) and View › Theme (`main/menu.ts`) list System, Light, Dark. Consider palette entries for Surfaces and Clay (`settings.set` already runs them from Settings).
6. **Elsewhere.** `useTheme`'s `THEME_SOURCE` (native chrome), `Settings.tsx`'s theme ids and `Settings.module.css`'s per-theme previews, the spotlight's vibrancy (follows light/dark), and `docs/ui-structure.md` › Design tokens.
7. **Check** each old preference opens looking as close as it can to what it was, light and dark, with Clay on and off.

## Open questions

- Should review (`--rev`) move off violet when the colour is violet-adjacent or green, as Mint did?
- A pale colour's focus ring is faint on white: give focus its own token (the ink, say) in the single theme?
- Should tinted surfaces' strength (`--lean`) be a setting, or stay one value?
