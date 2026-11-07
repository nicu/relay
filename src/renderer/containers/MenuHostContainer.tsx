import { type MenuRequest, useMenuRequest } from '../hooks/menuHost';
import { useMenuLevels } from '../hooks/useMenuLevels';
import { MenuLevelContainer } from './MenuLevelContainer';

/**
 * The window's menus (`useContextMenu`, `useMenuButton`): the one open, in
 * the top layer. Mount once per window.
 */
export function MenuHostContainer() {
  const request = useMenuRequest();
  return request ? <MenuContainer key={request.id} request={request} /> : null;
}

/**
 * One open menu and its open submenus, each beside its row. The chosen entry
 * runs after the whole menu closes and focus is back where it was.
 */
function MenuContainer({ request }: { request: MenuRequest }) {
  const { levels, load, openSub, closeFrom, onToggled } =
    useMenuLevels(request);
  return (
    <>
      {levels.map((level, depth) => (
        <MenuLevelContainer
          key={`${depth}:${level.label}`}
          level={level}
          top={depth === levels.length - 1}
          follow={!!request.options.follow}
          open={levels[depth + 1]?.from}
          load={load}
          onOpenSub={(item, row, lit) => openSub(depth, item, row, lit)}
          onCloseSubs={() => closeFrom(depth + 1)}
          onBack={depth > 0 ? () => closeFrom(depth) : undefined}
          onRun={(run) => request.close(run)}
          onToggled={onToggled}
          onDismiss={() => (depth === 0 ? request.close() : closeFrom(depth))}
        />
      ))}
    </>
  );
}
