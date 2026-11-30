'use client';
/* eslint-disable @next/next/no-img-element -- the intro's own small photos */
// The intro's five pages (row 122), ported from the app's components/k/Onboarding.tsx. One number, `pos` (the page,
// fractional while moving), is written to the --pos custom property and everything is CSS calc() from it: the pages
// follow the pointer 1:1, a release projects the flick and hands its velocity to a critically damped spring (one page
// at most), each scene's layers move at their own depth (parallax), and a page's small story plays once it is the
// settled page. Reduced motion: pages cross-fade, layers stay still, stories show their last frame. Esc or Skip closes
// it at any time; the page under it is inert.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { animate } from 'motion';
import { fill } from '@5argny/core/copy';
import { GOVERNORATES } from '@5argny/core/governorates';
import { bare, langPrefix } from '@5argny/core/rules/locale';
import { L, Ic, type StrokeName } from './icons';
import { askPosition } from './near';
import { useK, haptic, reduce } from './KProvider';
import { closeOnboarding, photosReady } from './onboarding';
import './onboarding.css';

const N = 5, BOX_W = 390, BOX_H = 400, TEXT_H = 196, MAX_W = 480;
const SPRING = { type: 'spring' as const, bounce: 0, duration: 0.5 };
const img = (n: number) => `/images/intro/h${n}.jpg`;
/** Rubber band past the first and last page (in pages). */
const band = (x: number) => (x * 0.55) / (1 + 0.55 * Math.abs(x));
const css = (o: Record<string, string | number>) => o as React.CSSProperties;

export default function Flow(): React.ReactNode {
  const { c, lang } = useK();
  const o = c.onboarding;
  const rtl = lang === 'ar', dir = rtl ? -1 : 1;
  const [index, setIndex] = useState(0);
  const [closing, setClosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => { let on = true; photosReady.then(() => { if (on) setReady(true); }); return () => { on = false; }; }, []);
  const [size, setSize] = useState({ w: 390, h: 800 });
  const root = useRef<HTMLDivElement>(null), pos = useRef(0), run = useRef<{ stop: () => void } | null>(null);
  const [host] = useState(() => document.createElement('div')); // put in the page by the effect (it survives StrictMode's mount, unmount, mount)

  const setPos = (v: number) => { pos.current = v; root.current?.style.setProperty('--pos', String(v)); };
  const glide = (to: number, velocity = 0) => {
    run.current?.stop();
    run.current = animate(pos.current, to, { ...(reduce() ? { duration: 0.2, ease: 'easeOut' as const } : { ...SPRING, velocity }), onUpdate: setPos, onComplete: () => setPos(to) });
  };
  const land = (to: number) => setIndex((i) => { if (i !== to) haptic(); return to; });
  const go = (i: number) => { const to = Math.max(0, Math.min(N - 1, i)); land(to); glide(to); };
  const close = () => { if (closing) return; setClosing(true); setTimeout(closeOnboarding, 300); };
  const allow = () => { if (busy) return; setBusy(true); askPosition().catch(() => false).finally(close); };
  const live = useRef({ go, close, index, dir });
  useEffect(() => { live.current = { go, close, index, dir }; });

  // the page under it is inert (and the screen reader's too); put back as it was
  useEffect(() => {
    document.body.appendChild(host);
    const was: Element[] = [];
    [...document.body.children].forEach((e) => { if (e !== host && !/^(SCRIPT|STYLE|NEXTJS-PORTAL)$/.test(e.tagName) && !e.hasAttribute('inert')) { e.setAttribute('inert', ''); was.push(e); } });
    root.current?.focus();
    return () => { was.forEach((e) => e.removeAttribute('inert')); host.remove(); run.current?.stop(); };
  }, [host]);

  useEffect(() => {
    const fit = () => setSize({ w: Math.min(innerWidth, MAX_W), h: innerHeight });
    fit(); addEventListener('resize', fit);
    const el = root.current, wheel = (e: Event) => e.preventDefault(); // the page behind never scrolls
    el?.addEventListener('wheel', wheel, { passive: false });
    return () => { removeEventListener('resize', fit); el?.removeEventListener('wheel', wheel); };
  }, []);

  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); go(index + (e.key === 'ArrowRight' ? 1 : -1) * dir); }
  };

  // 1:1 drag with Pointer Events; a vertical start gives the gesture up
  const drag = useRef<{ id: number; x: number; y: number; start: number; on: boolean; hist: [number, number][] } | null>(null);
  const down = (e: React.PointerEvent) => {
    run.current?.stop(); // grab it mid-flight: it continues from where it is on screen
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: pos.current, on: false, hist: [[e.timeStamp, e.clientX]] };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.on) {
      if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) { drag.current = null; return; }
      if (Math.abs(dx) < 12) return;
      d.on = true; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    d.hist.push([e.timeStamp, e.clientX]); if (d.hist.length > 8) d.hist.shift();
    const raw = d.start - (dx * dir) / size.w;
    setPos(raw < 0 ? band(raw) : raw > N - 1 ? N - 1 + band(raw - (N - 1)) : raw);
  };
  const up = (e: React.PointerEvent) => {
    const d = drag.current; drag.current = null;
    if (!d || !d.on) return;
    const recent = d.hist.filter(([t]) => e.timeStamp - t < 100), a = recent[0] ?? d.hist[0]!, b = d.hist[d.hist.length - 1]!;
    const v = b[0] > a[0] ? (-(b[1] - a[1]) * dir) / ((b[0] - a[0]) / 1000) / size.w : 0; // pages per second
    const from = Math.round(d.start), projected = Math.round(pos.current + v * 0.499); // Apple's projection, deceleration 0.998
    const to = Math.max(0, Math.min(N - 1, Math.max(from - 1, Math.min(from + 1, projected))));
    land(to); glide(to, v);
  };

  const sceneH = Math.max(220, size.h - 52 - TEXT_H - 132);
  const scale = Math.min(1, sceneH / BOX_H, size.w / BOX_W);
  const last = index === N - 1;
  const scenes = [<Now key={0} />, <Moods key={1} />, <Go5Scene key={2} />, <Keep key={3} />, <Near key={4} />];
  const other = rtl ? 'en' : 'ar';

  return createPortal(
    <div ref={root} className={`ob${ready ? ' ready' : ''}${closing ? ' closing' : ''}`} dir={rtl ? 'rtl' : 'ltr'} role="dialog" aria-modal="true" aria-label={o.pages[0]!.title} tabIndex={-1} onKeyDown={key}
      style={css({ '--pos': 0, '--w': `${size.w}px`, '--dir': dir, '--sc': scale, '--sh': `${sceneH}px` })} data-on={index}>
      <div className="ob-in">
        <div className="ob-pages" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          {scenes.map((scene, i) => (
            <section key={i} className="ob-page" style={css({ '--i': i })} aria-hidden={i !== index} data-i={i}>
              <div className="ob-scene"><div className="ob-box">{scene}</div></div>
              <div className="ob-words"><h2>{o.pages[i]!.title}</h2><p>{o.pages[i]!.body}</p></div>
            </section>
          ))}
        </div>

        <div className="ob-top">
          <button className="ob-link" onClick={() => location.assign(`${langPrefix(other)}${bare(location.pathname)}${location.search}`)}><L n="globe" />{rtl ? c.settings.english : c.settings.arabic}</button>
          {!last ? <button className="ob-link" onClick={close}>{o.skip}</button> : null}
        </div>

        <div className="ob-bottom">
          <div className="ob-dots" role="img" aria-label={fill(o.page, { n: index + 1, total: N })}>
            {Array.from({ length: N }, (_, i) => <i key={i} />)}<b />
          </div>
          <div className="ob-row">
            <button className="ob-round" aria-label={o.back} onClick={() => go(index - 1)} disabled={index === 0} style={{ opacity: index === 0 ? 0 : 1 }}><L n="chevron-left" /></button>
            <div className="ob-row grow" key={last ? 'last' : 'next'}>
              {last ? <>
                <button className="ob-pill ghost" onClick={close}>{o.notNow}</button>
                <button className="ob-pill primary grow" onClick={allow} disabled={busy}><Ic n="near" />{o.allow}</button>
              </> : <>
                <span className="grow" />
                <button className="ob-pill primary" onClick={() => go(index + 1)}>{o.next}<L n="arrow-right" /></button>
              </>}
            </div>
          </div>
        </div>
      </div>
    </div>, host);
}

/** A parallax layer of its page: k > 0 lags behind the page (further away), k < 0 runs ahead (closer). */
function Layer({ k, x, y, cls, children }: { k: number; x: number; y: number; cls?: string; children: React.ReactNode }) {
  return <div className={`ob-l${cls ? ' ' + cls : ''}`} style={css({ '--k': k, left: x, top: y })}>{children}</div>;
}
/** Shown only while its page sits still: a story's moving parts, which belong to no single layer. */
function Settled({ x, y, children }: { x: number; y: number; children: React.ReactNode }) {
  return <div className="ob-s" style={{ left: x, top: y }}>{children}</div>;
}
function Photo({ n, w, h, rot = 0, children }: { n: number; w: number; h: number; rot?: number; children?: React.ReactNode }) {
  return <div className="ob-ph" style={{ width: w, height: h, transform: `rotate(${rot}deg)` }}><div><img src={img(n)} alt="" draggable={false} decoding="async" />{children}</div></div>;
}
const Chip = ({ icon, text }: { icon: string; text: string }) => <div className="ob-chip"><L n={icon} />{text}</div>;

// 1. Where to go, right now: a fanned stack of real places, the front one open now, its distance and time left.
function Now() {
  const { c } = useK();
  return <>
    <Layer k={0.45} x={26} y={92}><Photo n={5} w={140} h={180} rot={-8} /></Layer>
    <Layer k={0.25} x={224} y={80}><Photo n={1} w={140} h={180} rot={7} /></Layer>
    <Layer k={0} x={95} y={50}><Photo n={4} w={200} h={262}><span className="live-pill ob-open"><i className="live" />{c.open.openNow}</span></Photo></Layer>
    <Layer k={-0.22} x={196} y={296}><Chip icon="map-pin" text={fill(c.units.kmAway, { km: '1.2' })} /></Layer>
    <Layer k={-0.1} x={54} y={318}><Chip icon="clock" text={fill(c.open.left, { dur: `3${c.units.hour}` })} /></Layer>
  </>;
}

// 2. Go by your mood: the five intents as tiles at different depths; a ring picks one after another.
const MOODS: { icon: StrokeName; key: 'eat' | 'coffee' | 'fun' | 'history' | 'stay'; x: number; y: number; k: number }[] = [
  { icon: 'fork', key: 'eat', x: 32, y: 66, k: 0.5 }, { icon: 'cup', key: 'coffee', x: 147, y: 50, k: 0.2 }, { icon: 'fun', key: 'fun', x: 262, y: 66, k: -0.15 },
  { icon: 'history', key: 'history', x: 90, y: 200, k: 0.35 }, { icon: 'stay', key: 'stay', x: 205, y: 200, k: 0.02 },
];
function Moods() {
  const { c } = useK();
  return <>
    {MOODS.map((m) => (
      <Layer key={m.key} k={m.k} x={m.x} y={m.y}>
        <div className="ob-tile"><span><Ic n={m.icon} /></span><b>{c.intents[m.key]}</b></div>
      </Layer>
    ))}
    <Settled x={0} y={0}><div className="ob-ring" /></Settled>
  </>;
}

// 3. Can't decide? 5argny!: a deck; the dice rolls, a new card is dealt, and the 5argny! arrow takes off.
function Go5Scene() {
  const { c, lang } = useK();
  const giza = GOVERNORATES.giza!;
  return <>
    <Layer k={0.45} x={85} y={64}><Photo n={6} w={220} h={290} rot={-7} /></Layer>
    <Layer k={0.28} x={85} y={58}><Photo n={2} w={220} h={290} rot={5} /></Layer>
    <Layer k={0} x={85} y={50}>
      <div className="ob-deck">
        <div className="ob-deck-img"><img src={img(3)} alt="" draggable={false} /><img className="ob-deal" src={img(6)} alt="" draggable={false} /></div>
        <div className="ob-deck-body">
          <b>{lang === 'ar' ? giza.ar : giza.en}</b>
          <span><L n="history" />{c.intents.history}</span>
          <div className="ob-deck-act"><span className="ob-go5"><L n="navigation" />{c.go5.label}</span><span className="ob-dice"><L n="dices" /></span></div>
        </div>
      </div>
    </Layer>
    <Settled x={120} y={268}><div className="ob-fly"><L n="navigation" /></div></Settled>
  </>;
}

// 4. Keep the good ones: the heart fills, the place flies into a collection, which takes it.
function Keep() {
  const { c } = useK();
  return <>
    <Layer k={0.3} x={206} y={150}>
      <div className="ob-col">
        <div className="ob-col-grid">{[5, 6, 3, 4].map((n, j) => <img key={j} src={img(n)} alt="" draggable={false} />)}</div>
        <b>{c.onboarding.collection}</b><span>{fill(c.common.places, { n: 5 })}</span>
      </div>
    </Layer>
    <Layer k={-0.05} x={34} y={50}>
      <Photo n={1} w={182} h={232} rot={-4}><span className="ob-heart"><Ic n="heart" /><Ic n="heart" /></span></Photo>
    </Layer>
    <Settled x={152} y={70}><img className="ob-into" src={img(1)} alt="" draggable={false} /></Settled>
  </>;
}

// 5. See what's near you: the pin with its arrow, distance rings, and the governorates' landmarks around it.
const CX = 195, CY = 186;
const PLACES = [
  { gov: 'cairo', r: 80, a: -35, km: 3, k: 0.35 }, { gov: 'giza', r: 80, a: 150, km: 9, k: 0.35 },
  { gov: 'alexandria', r: 120, a: -120, km: 218, k: 0.2 }, { gov: 'red_sea', r: 120, a: 30, km: 450, k: 0.2 },
  { gov: 'luxor', r: 160, a: 200, km: 640, k: 0.05 }, { gov: 'aswan', r: 160, a: 75, km: 880, k: 0.05 },
];
function Near() {
  const { c } = useK();
  const ring = (d: number, k: number, dashed?: boolean) => <Layer k={k} x={CX - d / 2} y={CY - d / 2}><div className={`ob-circ${dashed ? ' dashed' : ''}`} style={{ width: d, height: d }} /></Layer>;
  return <>
    {ring(320, 0.05, true)}{ring(240, 0.2)}{ring(160, 0.35)}
    <Settled x={CX - 66} y={CY - 66}><div className="ob-pulse" /></Settled>
    {PLACES.map((p, j) => {
      const g = GOVERNORATES[p.gov]!, rad = (p.a * Math.PI) / 180;
      return (
        <Layer key={p.gov} k={p.k} x={CX + p.r * Math.cos(rad) - 22} y={CY + p.r * Math.sin(rad) - 22} cls="ob-gov">
          <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d={g.d} /></svg></span>
          <em style={{ '--n': j } as React.CSSProperties}>{fill(c.units.km, { km: p.km })}</em>
        </Layer>
      );
    })}
    <Layer k={0} x={CX - 26} y={CY - 40} cls="ob-pin"><img src="/brand/khargny-mark.svg" alt="" width={52} height={65} draggable={false} /><L n="navigation" /></Layer>
  </>;
}
