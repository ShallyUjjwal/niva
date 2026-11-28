// VendorOfferingCarousel — horizontal scroll-snap carousel for a vendor page's
// product/service rows (§3–§12 of the vendor-catalog carousel spec).
//
// Principles:
// • The FULL item list is rendered — no slice(), no data limits. What is cut
//   by the viewport is a layout decision, never a data decision.
// • Native horizontal scrolling (touch/trackpad) + drag with mouse. The old
//   circular arrow buttons are replaced by quiet hold-to-slide edge rails:
//   press & hold a rail to drift slowly and continuously in that direction,
//   quick-tap a rail to glide one comfortable step (§ interaction revision).
// • Cards keep their existing NIVA components (ProductCard / VendorServiceCard)
//   untouched; this wrapper only sets their slide width (§6: no redesign).
// • Rails sit in dedicated grid columns OUTSIDE the scroll container, so they
//   never cover images, badges, titles or prices, and there is deliberate
//   spacing between a rail and the first/last visible card.
// • Finite carousel: no duplication, no auto-scroll marquee (§20) — the track
//   scrolls only as far as the real content, and rails disable/hide at the
//   boundaries.
import React, { useRef, useState, useCallback, useEffect, useLayoutEffect } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

// Hold-to-scroll tuning (gentle drift, not page snapping):
const HOLD_SPEED = 120; // px per second while a rail is held (§: 100–140 px/s)
const TAP_MS = 260;     // a press shorter than this on a rail = quick tap → glide a step
const FRAME_MS = 16;    // ~60fps scheduling; elapsed-time based movement

export default function VendorOfferingCarousel({ items, renderItem, ariaLabel }) {
  const trackRef = useRef(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const dragRef = useRef(null); // { startX, startScroll, moved, pointerId }
  const [holdDir, setHoldDir] = useState(0); // −1 left rail held, +1 right rail held, 0 idle

  // -----------------------------------------------------------------------
  // Quick-tap glide. Animated scroll driven by a setTimeout chain instead of
  // the native scrollTo({behavior:'smooth'}) or a requestAnimationFrame loop.
  //
  // Why: embedded webviews (Chromium inside preview/IDE panels) can have BOTH
  // CSS smooth scrolling disabled (scrollTo(behavior:'smooth') silently moves
  // 0px) AND requestAnimationFrame suspended when the panel is occluded
  // (rAF fires zero frames, so a rAF loop stalls after its first frame).
  // A setTimeout(…, FRAME_MS) chain keeps firing in every environment we run
  // in, still animates at roughly frame rate, and degrades correctly:
  // prefers-reduced-motion jumps instantly; unmount cancels cleanly.
  // The slow hold-scroll below uses the same proven scheduling mechanism.
  // -----------------------------------------------------------------------
  const animRef = useRef(null);
  const cancelGlide = useCallback(() => {
    if (animRef.current) { clearTimeout(animRef.current); animRef.current = null; }
  }, []);
  const animateScrollTo = useCallback((target) => {
    const track = trackRef.current;
    if (!track) return;
    cancelGlide();
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const max = track.scrollWidth - track.clientWidth;
    const to = Math.max(0, Math.min(max, target));
    if (reduce) { track.scrollLeft = to; return; }
    const from = track.scrollLeft;
    const dist = to - from;
    if (Math.abs(dist) < 2) { track.scrollLeft = to; return; }
    const DURATION = 380;
    const t0 = performance.now();
    // ease-out cubic: fast start, gentle settle (calm, not aggressive)
    const tick = () => {
      const now = performance.now();
      const p = Math.min(1, (now - t0) / DURATION);
      track.scrollLeft = from + dist * (1 - Math.pow(1 - p, 3));
      if (p < 1) animRef.current = setTimeout(tick, FRAME_MS);
      else { animRef.current = null; track.scrollLeft = to; }
    };
    tick();
  }, [cancelGlide]);

  // Recompute rail enablement after render, on resize, and on scroll.
  const updateRangeState = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const maxScroll = track.scrollWidth - track.clientWidth;
    setCanPrev(track.scrollLeft > 1);
    setCanNext(track.scrollLeft < maxScroll - 1);
  }, []);

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    updateRangeState();
    track.addEventListener('scroll', updateRangeState, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateRangeState) : null;
    if (ro) ro.observe(track);
    window.addEventListener('resize', updateRangeState);
    return () => {
      track.removeEventListener('scroll', updateRangeState);
      ro?.disconnect();
      window.removeEventListener('resize', updateRangeState);
    };
  }, [items, updateRangeState]);

  const scrollByCards = useCallback((dir) => {
    const track = trackRef.current;
    if (!track) return;
    // One "step" ≈ one card + gap, so taps feel card-based (§12).
    const slides = track.querySelectorAll('[data-carousel-slide]');
    const gap = 18;
    let step = track.clientWidth - gap; // sane default when no slides measured
    if (slides.length >= 2) {
      const rects = [slides[0], slides[1]].map(s => s.getBoundingClientRect());
      step = Math.abs(rects[1].left - rects[0].left);
      if (!Number.isFinite(step) || step <= 0) step = track.clientWidth - gap;
    }
    // Glide a comfortable chunk of ~3 cards, falling back to half the viewport.
    animateScrollTo(track.scrollLeft + dir * Math.max(step, track.clientWidth / 2));
  }, [animateScrollTo]);

  // -----------------------------------------------------------------------
  // Hold-to-slide — one loop maximum, elapsed-time based, clamped at bounds.
  // Runs while a rail is pressed; each frame advances scrollLeft by
  // HOLD_SPEED * dt so the drift is identical at any timer resolution.
  // -----------------------------------------------------------------------
  const holdRef = useRef({ active: false, dir: 0, timer: 0, startAt: 0 });

  const stopHold = useCallback(() => {
    const h = holdRef.current;
    if (h.timer) { clearTimeout(h.timer); h.timer = 0; }
    const wasActive = h.active;
    h.active = false;
    h.dir = 0;
    if (wasActive) setHoldDir(0); // re-render rails to their quiet state
  }, []);

  const startHold = useCallback((dir) => {
    const track = trackRef.current;
    if (!track) return;
    const h = holdRef.current;
    if (h.active) {
      if (h.dir === dir) return; // already holding this direction — no duplicate loop
      clearTimeout(h.timer);     // direction change: restart below
    }
    cancelGlide(); // a deliberate hold always takes over from a tap glide
    h.active = true;
    h.dir = dir;
    h.startAt = performance.now();
    setHoldDir(dir);
    let last = h.startAt;
    const tick = () => {
      if (!holdRef.current.active) return;
      const t = trackRef.current;
      if (!t) { stopHold(); return; }
      const now = performance.now();
      const dt = Math.min(64, now - last); // clamp tab-switch gaps
      last = now;
      const max = t.scrollWidth - t.clientWidth;
      const next = t.scrollLeft + dir * HOLD_SPEED * (dt / 1000);
      t.scrollLeft = Math.max(0, Math.min(max, next));
      const atEdge = dir < 0 ? t.scrollLeft <= 0 : t.scrollLeft >= max - 0.5;
      if (atEdge) { stopHold(); return; } // boundary reached: stop cleanly
      holdRef.current.timer = setTimeout(tick, FRAME_MS);
    };
    tick();
  }, [cancelGlide, stopHold]);

  // Window-level safety nets while a rail is held: release outside the rail,
  // pointercancel, window blur or a hidden tab must never leave the loop
  // running. A very short press (< TAP_MS) counts as a quick tap → glide.
  useEffect(() => {
    if (!holdDir) return undefined;
    const onUp = () => {
      const h = holdRef.current;
      const quick = h.active && (performance.now() - h.startAt) < TAP_MS;
      const dir = h.dir;
      stopHold();
      if (quick && dir) scrollByCards(dir);
    };
    const end = () => stopHold();
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('pointercancel', end, { passive: true });
    window.addEventListener('blur', end);
    const onVisibility = () => { if (document.hidden) end(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('blur', end);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [holdDir, stopHold, scrollByCards]);

  // Unmount (tab switch, navigation) — nothing may outlive the component.
  useEffect(() => () => {
    stopHold();
    cancelGlide();
  }, [stopHold, cancelGlide]);

  // Keyboard: the track itself is focusable and answers ←/→ (below). Rails
  // additionally answer ←/→ and native Enter/Space so the interaction has a
  // non-pointer equivalent (the accessible alternative for reduced motion too).
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const track = trackRef.current;
      if (!track || !track.contains(e.target)) return;
      e.preventDefault();
      scrollByCards(e.key === 'ArrowRight' ? 1 : -1);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [scrollByCards]);

  const onPointerDown = (e) => {
    const track = trackRef.current;
    if (!track || e.button !== 0) return;
    // Don't hijack presses on buttons/links inside the cards.
    if (e.target.closest('button, a, [data-no-drag]')) return;
    dragRef.current = {
      startX: e.clientX,
      startScroll: track.scrollLeft,
      moved: false,
      pointerId: e.pointerId,
    };
  };
  const onPointerMove = (e) => {
    const drag = dragRef.current;
    const track = trackRef.current;
    if (!drag || !track || e.pointerId !== drag.pointerId) return;
    const dx = e.clientX - drag.startX;
    if (Math.abs(dx) > 4) drag.moved = true;
    track.scrollLeft = drag.startScroll - dx;
    // Native momentum continues from here? Native wheel/touch already gives
    // momentum; for mouse drag we intentionally stop at release (calm, not
    // aggressive flick physics) per §5.
  };
  const endDrag = () => { dragRef.current = null; };

  const railButton = (dir) => {
    const canScroll = dir < 0 ? canPrev : canNext;
    const Icon = dir < 0 ? ChevronLeft : ChevronRight;
    return (
      <button
        type="button"
        className="vendor-hold-rail"
        data-active={holdDir === dir ? 'true' : undefined}
        aria-label={`${dir < 0 ? 'Scroll left' : 'Scroll right'} — hold to scroll continuously`}
        aria-disabled={!canScroll}
        disabled={!canScroll}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          e.preventDefault(); // no text selection / image drag (§ technical)
          startHold(dir);
        }}
        onPointerLeave={() => {
          // Pointer moved away from the control → stop immediately (mouse).
          if (holdRef.current.active && holdRef.current.dir === dir) stopHold();
        }}
        // Keyboard activation (native click with detail 0): glide one step.
        onClick={(e) => { if (e.detail === 0) scrollByCards(dir); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            scrollByCards(e.key === 'ArrowLeft' ? -1 : 1);
          }
        }}
      >
        <Icon size={15} strokeWidth={2.2} />
      </button>
    );
  };

  if (!items || items.length === 0) return null;

  return (
    <div style={{ position: 'relative' }} data-vendor-carousel>
      {/* Side columns keep the rails off the cards entirely; the column gap
          is the deliberate spacing between a control and the card row. */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: '28px minmax(0, 1fr) 28px',
        columnGap: 10,
        alignItems: 'stretch',
      }}>
        {railButton(-1)}

        {/* The track: only this element scrolls horizontally — the page never
            gets a horizontal scrollbar (§11). Cards are untouched. */}
        <div
          ref={trackRef}
          role="group"
          aria-label={ariaLabel}
          tabIndex={0}
          className="vendor-carousel-track"
          style={{
            display: 'grid',
            gridAutoFlow: 'column',
            gridAutoColumns: 'minmax(min(280px, 78vw), 1fr)',
            gap: 18,
            overflowX: 'auto',
            scrollSnapType: 'x proximity',
            paddingBottom: 8,
            // Hide the native scrollbar; rails + partial peek communicate both.
            scrollbarWidth: 'none',
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerLeave={endDrag}
          onPointerCancel={endDrag}
        >
          {items.map((item, i) => (
            <div
              key={item.id ?? i}
              data-carousel-slide
              style={{ scrollSnapAlign: 'start', minWidth: 0 }}
            >
              {renderItem(item, i)}
            </div>
          ))}
        </div>

        {railButton(1)}
      </div>
    </div>
  );
}
