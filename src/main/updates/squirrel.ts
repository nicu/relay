// Squirrel.Windows' RELEASES file: one package per line, `<SHA1> <file> <size>`.
// The app downloads it and the packages it names into a folder of its own
// and points Squirrel there (docs/updates.md › Windows). Electron-free.

import { isPlainName } from './manifest';
import { UpdateRefused } from './verify';

export interface SquirrelPackage {
  sha1: string;
  name: string;
  size: number;
}

/** The packages a RELEASES file names; throws on a line that isn't one. */
export function parseReleases(text: string): SquirrelPackage[] {
  const packages = text
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const match = /^([0-9a-fA-F]{40})\s+(\S+)\s+(\d+)$/.exec(line);
      const name = match?.[2] ?? '';
      if (!match || !isPlainName(name) || !name.endsWith('.nupkg'))
        throw new UpdateRefused('The update’s RELEASES file is malformed.');
      return { sha1: match[1].toLowerCase(), name, size: Number(match[3]) };
    });
  if (!packages.length)
    throw new UpdateRefused('The update’s RELEASES file names no package.');
  return packages;
}
