'use client';

// DATABASE LOADING — one place, one position, everywhere in the project:
// the exact centre (width and height) of the page content area. It is drawn over the page (fixed, in <body>),
// from the right edge of the sidebar (when the page has one) to the right edge of the window, so no parent layout,
// padding or min-height can move it. `className` is accepted for the old call sites but no longer changes the position.

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/** A page that keeps its tabs mounted (the hidden ones too) wraps each tab in this: a loader of a hidden tab must not be drawn. */
export const TabLoaderActiveContext = createContext(true);

interface TabLoaderProps {
  /** kept so existing call sites compile; the position is the same for everyone */
  className?: string;
}

// if two loaders are on screen at once, only the first one is drawn (no overlapping numbers)
let nextId = 1;
const live: number[] = [];
const subs = new Set<() => void>();
const notify = () => subs.forEach((f) => f());

/** the left edge of the content area = the right edge of the page's fixed sidebar (0 when there is none / on a phone) */
function useContentLeft() {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    let ro: ResizeObserver | null = null;
    let watched: Element | null = null;

    const findSidebar = (): HTMLElement | null => {
      if (window.innerWidth < 1024) return null;
      for (const a of Array.from(document.querySelectorAll('aside')) as HTMLElement[]) {
        if (getComputedStyle(a).position !== 'fixed') continue;
        const r = a.getBoundingClientRect();
        if (r.width > 0 && r.left >= -1 && r.left < 4 && r.right < window.innerWidth * 0.6) return a;
      }
      return null;
    };
    const measure = () => {
      const a = findSidebar();
      setLeft(a ? Math.max(0, Math.round(a.getBoundingClientRect().right)) : 0);
      if (a && a !== watched) {
        ro?.disconnect();
        ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null; // follows the collapse / expand animation
        ro?.observe(a);
        watched = a;
      }
    };
    measure();
    const t1 = setTimeout(measure, 60); // the sidebar may mount just after the loader
    const t2 = setTimeout(measure, 400);
    window.addEventListener('resize', measure);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      window.removeEventListener('resize', measure);
      ro?.disconnect();
    };
  }, []);
  return left;
}

export default function TabLoader(_props: TabLoaderProps) {
  const [progress, setProgress] = useState(0);
  const [mounted, setMounted] = useState(false);
  const [id] = useState(() => nextId++);
  const [, force] = useState(0);
  const left = useContentLeft();
  const contextActive = useContext(TabLoaderActiveContext);
  // The overlay is drawn in <body>, so a loader inside a hidden tab (display: none) would cover the visible one.
  // The marker stays where the loader was placed: no boxes = hidden. Checked again so it appears when its tab is opened.
  const markerRef = useRef<HTMLSpanElement>(null);
  const [onScreen, setOnScreen] = useState(false);
  useEffect(() => {
    const check = () => setOnScreen(!!markerRef.current && markerRef.current.getClientRects().length > 0);
    check();
    const timer = setInterval(check, 100);
    return () => clearInterval(timer);
  }, []);
  const active = contextActive && onScreen;

  useEffect(() => {
    if (!active) return;
    setMounted(true);
    live.push(id);
    notify();
    const rerender = () => force((n) => n + 1);
    subs.add(rerender);
    return () => {
      subs.delete(rerender);
      const i = live.indexOf(id);
      if (i >= 0) live.splice(i, 1);
      notify();
    };
  }, [id, active]);

  useEffect(() => {
    const interval = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 95) return 95;

        let inc = 0;
        if (prev < 60) inc = Math.floor(Math.random() * 10) + 5;
        else if (prev < 85) inc = Math.floor(Math.random() * 4) + 1;
        else if (prev < 93) inc = Math.floor(Math.random() * 2) + 0.5;
        else inc = Math.random() > 0.8 ? 0.1 : 0;

        const nextVal = prev + inc;
        return nextVal >= 95 ? 95 : parseFloat(nextVal.toFixed(1));
      });
    }, 100);

    return () => clearInterval(interval);
  }, []);

  const marker = <span ref={markerRef} aria-hidden className="absolute w-0 h-0" />;
  if (!active || !mounted || live[0] !== id) return marker;
  const displayProgress = Math.floor(progress);

  const overlay = createPortal(
    <div
      className="fixed top-0 right-0 bottom-0 z-40 flex flex-col items-center justify-center select-none pointer-events-none"
      style={{ left }}
    >
      <div className="db-load-title">
        DATABASE <span>LOADING...</span>
      </div>

      <div className="db-load-spinner">
        <div className="db-load-spinner-outer" />
        <div className="db-load-spinner-inner" />
        <div className="db-load-pct">{displayProgress}%</div>
      </div>
    </div>,
    document.body,
  );

  return (
    <>
      {marker}
      {overlay}
    </>
  );
}
