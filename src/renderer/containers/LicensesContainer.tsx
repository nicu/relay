import { useEffect, useState } from 'react';
import { plural } from '../../shared/format';
import type { ThirdPartyLicense } from '../../shared/licenses';
import { matchIn } from '../../shared/text-match';
import { ShortcutsEditorLayout } from '../layouts/ShortcutsEditorLayout';
import { LicenseRowPresenter } from '../presenters/LicenseRowPresenter';
import { ShortcutGroupPresenter } from '../presenters/ShortcutGroupPresenter';
import { SearchField, SettingsEmpty, Text } from '../primitives';

/**
 * Settings › Licenses: every open-source package Relay ships with
 * (`virtual:licenses`, built from the lockfile), grouped by license, with a
 * filter; Show opens a package's license text in place.
 */
export function LicensesContainer() {
  const [all, setAll] = useState<ThirdPartyLicense[]>();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const needle = query.trim().toLowerCase();

  // The texts are large; they load with the page, not with the app.
  useEffect(() => {
    let live = true;
    void import('virtual:licenses').then((module) => {
      if (live) setAll(module.licenses);
    });
    return () => {
      live = false;
    };
  }, []);

  const toggle = (key: string) =>
    setOpen((last) => {
      const next = new Set(last);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  // One group per license, the most used first.
  const byLicense = new Map<string, ThirdPartyLicense[]>();
  for (const pkg of all ?? []) {
    if (needle && !`${pkg.name} ${pkg.license}`.toLowerCase().includes(needle))
      continue;
    byLicense.set(pkg.license, [...(byLicense.get(pkg.license) ?? []), pkg]);
  }
  const groups = [...byLicense].sort(
    ([a, left], [b, right]) => right.length - left.length || a.localeCompare(b),
  );

  return (
    <ShortcutsEditorLayout
      search={
        <SearchField
          label="Search packages"
          placeholder="Search packages"
          value={query}
          onChange={setQuery}
        />
      }
      groups={
        !all ? null : groups.length > 0 ? (
          groups.map(([license, packages]) => (
            <ShortcutGroupPresenter
              key={license}
              title={license}
              note={plural(packages.length, 'package')}
            >
              {packages.map((pkg) => {
                const key = `${pkg.name}@${pkg.version}`;
                return (
                  <LicenseRowPresenter
                    key={key}
                    row={{
                      name: pkg.name,
                      version: pkg.version,
                      match: needle ? matchIn(pkg.name, needle) : undefined,
                      text: pkg.text,
                      expanded: open.has(key),
                    }}
                    onToggle={() => toggle(key)}
                  />
                );
              })}
            </ShortcutGroupPresenter>
          ))
        ) : (
          <SettingsEmpty
            title="No packages found"
            note="Try “react”, “tiptap” or “MIT”."
          />
        )
      }
      footer={
        <Text variant="detailMuted">
          Chromium’s own notices ship with Electron, in LICENSES.chromium.html
          beside the app.
        </Text>
      }
    />
  );
}
