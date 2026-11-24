// What `CommandPalettePresenter` draws, shaped.

import type { PaletteListSectionView } from './paletteList';
import type { PaletteRowView } from './commandPaletteRows';

export type PaletteSectionView = PaletteListSectionView<PaletteRowView>;
