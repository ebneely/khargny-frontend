'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';

import { useShouldReduceMotion } from '@animate-ui/react/utils/motion';

// React 19.3 (the canary the App Router bundles) has ViewTransition; @types/react 19.0 does not know it yet
const { ViewTransition } = React as unknown as {
  ViewTransition?: React.ComponentType<{
    enter?: string;
    exit?: string;
    update?: string;
    share?: string;
    children: React.ReactNode;
  }>;
};

// The page change (owner 2026-12-03: "native animation that doesn't affect phone fps"): the browser's View Transitions with
// opacity and transform only, written as CSS animations on the page's ::view-transition-old/new pseudos (web.css, .pt-out and
// .pt-in), so they run on the compositor and no script runs per frame. React starts the transition itself, only when the
// page really changes, and a browser without View Transitions navigates at once. Reduced motion passes 'none': React then
// starts no transition at all.
const webkit = typeof navigator !== 'undefined' && /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Android/.test(navigator.userAgent);

type PageTransitionProps = React.ComponentProps<'div'> & {
  pageKey?: React.Key;
};

function PageTransition({
  pageKey,
  ref,
  children,
  ...props
}: PageTransitionProps) {
  const pathname = usePathname();
  const key = pageKey ?? pathname;
  // WebKit (Safari, every iPhone browser) gets no page transition (owner 2026-12-03, live bug): there a transition could stay stuck on
  // the old page's snapshot, so a tab tap moved the pill but the page never changed; r72 also measured 70-79 % dropped frames with it
  const reduce = useShouldReduceMotion() || webkit;
  const page = (
    <div ref={ref} data-slot="page-transition" {...props}>
      {children}
    </div>
  );
  if (!ViewTransition) return <React.Fragment key={key}>{page}</React.Fragment>;
  return (
    <ViewTransition
      key={key}
      enter={reduce ? 'none' : 'pt-in'}
      exit={reduce ? 'none' : 'pt-out'}
      update="none"
      share="none"
    >
      {page}
    </ViewTransition>
  );
}

export { PageTransition, type PageTransitionProps };
