# One theme

Relay will have one theme, set by three things: a colour, whether the surfaces stay neutral or lean to it, and Clay on or off; light, dark or the system's on top. The Dynamic themes are that theme today. Graphite, Paper, Clay and Clay Dark stay until the user has compared them and is happy with Dynamic; this is the plan for removing them then.

## Where it stands

- **Dynamic matches Graphite and Paper.** With the default colour (`#5e6ad2`, Indigo) and neutral surfaces, every surface, line, text and accent token of Dynamic Dark comes out within 2/255 of Graphite's, and Dynamic's of Paper's (the dark accent's ink differs by 5 in one channel: it takes the seed's hue, Graphite's a few degrees off it). Shadows, scrims, glass and the menu's lit row are Graphite's and Paper's own values.
- **The colour** (`seed`) is the accent at Graphite's tones in both modes: `--sel` at L 0.567 with white text, its ink lighter in dark and darker in light, chroma capped at 0.17 so a loud colour stays calm. A light colour (mint) still gets a mid-tone fill with white text, not Graphite Mint's pale fill with dark text.
- **Surfaces** (`surfaces`): `neutral` puts Graphite's and Paper's tones on Graphite's own cool grey (hue 286, their tiny chroma); statuses and identity colours are Graphite's and Paper's exactly. `tinted` moves the hue to the seed's and adds `--lean` (0.009) to every surface and text chroma; statuses take 12% of the seed, and types, epics and sources take it too at one tone per mode.
- **Clay** (`clay`): Clay's radii (pills, rounder cards and fields), its soft light-and-shade instead of hairlines (`--raised`, `--sunken`, `--well`, ...), and surfaces close to one tone at Clay's lightnesses. The shade takes the surfaces' hue and an accent fill's shadow the accent's. It does not bring Clay's cream or teal: with neutral surfaces it is a grey Clay; Clay's look comes from Teal or Brown with tinted surfaces.
- The fixed themes' Accent (Indigo, Mint, Emerald) no longer reaches the Dynamic themes.

## Removing the fixed themes

1. **Preferences.** `ThemePreference` (`shared/window-frame.ts`) becomes `system | light | dark`. Read old values once (`normalizePreferences` and the `app.theme` store's reader): `graphite` → `dark`, `paper` → `light`, `clay` → `light` with `clay: true`, `seed: '#0f5257'`, `surfaces: 'tinted'`; `clay-dark` → `dark` with `clay: true`, `seed: '#4fb3a8'`, `surfaces: 'tinted'`; `dynamic` → `light`, `dynamic-dark` → `dark`. The `accent` preference goes; if the theme was a fixed one, its accent becomes the seed (Indigo `#5e6ad2`, Mint `#9fe8c4`, Emerald `#3ddc84`).
2. **System.** `useResolvedTheme` resolves `system` to light or dark from `prefers-color-scheme`, as now, and `data-theme` takes `light` / `dark`.
3. **Tokens.** The Dynamic blocks become the theme blocks (`:root[data-theme='light']`, `:root[data-theme='dark']`, the Clay ones under `[data-clay='on']`). Delete the Graphite, Paper, Clay and Clay Dark blocks, the Accents section (`data-accent`), the fixed themes' preview tokens (`--preview-graphite-*`, `-paper-*`, `-clay-*`, `-clay-dark-*`), and the selectors that list them (Settings' scrim and shadows, the Clay radii). `--surface-seed`, `--lean` and `--seed-mix` stay on `:root`.
4. **Settings.** Appearance › Theme becomes System / Light / Dark (the theme cards drawn from the theme's own tokens), then Colour, Surfaces and Clay; the Dynamic theme group and the Accent row go. `DYNAMIC_PREFS` and the switch to Dynamic in `SettingsRowContainer` go.
5. **Commands and menus.** `app.setTheme`'s palette entries (`shared/commands.ts`) and View › Theme (`main/menu.ts`) list System, Light, Dark. Consider palette entries for Surfaces and Clay (`settings.set` already runs them from Settings).
6. **Elsewhere.** `useTheme`'s `THEME_SOURCE` (native chrome), `Settings.tsx`'s theme ids and `Settings.module.css`'s per-theme previews, the spotlight's vibrancy (follows light/dark), and `docs/ui-structure.md` › Design tokens.
7. **Check** each old preference opens looking as close as it can to what it was, light and dark, with Clay on and off.

## Open questions

- Should a light colour keep a pale fill with dark text (Graphite Mint) instead of a mid tone with white?
- Clay with neutral surfaces is grey; should the Clay switch also suggest a warm colour, or is Brown in the presets enough?
- Should tinted surfaces' strength (`--lean`) be a setting, or stay one value?
