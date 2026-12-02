'use client';
// The phone tab bar (owner 2026-12-02): Animate UI's BottomNavigation on the 5argny glass. One highlight pill springs to
// the current tab (selection spring, stiffness 300 / damping 30), items press to 0.97, labels always show, the bar never
// hides on scroll. The pill moves on the press (the store's tab changes before the page arrives). Under reduced motion
// the primitive's ReducedMotionConfig makes the pill jump. A tap on Map while on the map still resets it (map-view.tsx
// catches the /map/ link click at the document).
import { memo } from 'react';
import Link from 'next/link';
import {
  BottomNavigation, BottomNavigationHighlight, BottomNavigationHighlightItem, BottomNavigationItem, BottomNavigationLabel,
} from '@animate-ui/react/primitives/bottom-navigation';
import { Ic } from './icons';
import { haptic } from './KProvider';

type Item = { key: string; href: string; label: string; icon: Parameters<typeof Ic>[0]['n'] };

export const TabBar = memo(function TabBar({ items, current, label, dir, onPick }: { items: Item[]; current: string; label: string; dir: 'ltr' | 'rtl'; onPick: (key: string) => void }) {
  return <BottomNavigation value={current} onValueChange={onPick} scrollBehavior="none" className="bnav" aria-label={label} dir={dir} onPointerDown={haptic}>
    <BottomNavigationHighlight className="bnav-pill">
      <ul className="bnav-row">
        {items.map((it) => <li key={it.key}>
          <BottomNavigationHighlightItem value={it.key}>
            <BottomNavigationItem value={it.key} asChild tapScale={0.97}>
              <Link href={it.href} prefetch className="bnav-item" draggable={false}>
                <Ic n={it.icon} /><BottomNavigationLabel show="always" className="bnav-label">{it.label}</BottomNavigationLabel>
              </Link>
            </BottomNavigationItem>
          </BottomNavigationHighlightItem>
        </li>)}
      </ul>
    </BottomNavigationHighlight>
  </BottomNavigation>;
});
