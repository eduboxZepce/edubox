'use client';

import * as React from 'react';
import Image from 'next/image';
import Box from '@mui/material/Box';
import { keyframes } from '@mui/material/styles';

export type HeroSlide = {
  src: string;
  alt: string;
  /** CSS `object-position` — which part of the photo survives the crop. */
  position: string;
};

/** How long a photo is held before the next one starts fading in. */
const HOLD_MS = 7000;
/** The cross-fade itself. Long enough to read as a dissolve, not a cut. */
const FADE_MS = 1600;

/*
 * A slow push-in while a photo is on screen. It runs across the hold *and* the
 * fade out (the hold includes the fade in), so the outgoing photo is still moving while it dissolves — stopping
 * it at the start of the fade reads as a stutter.
 */
const pushIn = keyframes`
  from { transform: scale(1); }
  to   { transform: scale(1.06); }
`;

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

function subscribeToMotionPreference(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** Slide 0 first, the rest in a random order. */
function shuffledOrder(count: number) {
  const rest = Array.from({ length: count - 1 }, (_, i) => i + 1);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return [0, ...rest];
}

/**
 * The hero's background: the photos from `brand/hero/`, cross-faded.
 *
 * ## The first photo is fixed, the rest are shuffled
 *
 * The first slide is server-rendered and preloaded — it is the page's largest
 * paint, so it has to be in the HTML and cannot depend on a random number
 * (the landing page is cached for an hour, and a pick made on the server would
 * be everybody's pick for that hour). Every other photo follows in a fresh
 * random order per visit, so two visits differ from the second photo onwards
 * without the first paint ever changing.
 *
 * The order is drawn in a state initializer, so the server and the browser
 * draw different ones — harmlessly, because until playback starts (which the
 * server never does) only slide 0 is rendered and the order is not in the
 * markup at all.
 *
 * ## Photos load one ahead, and only when needed
 *
 * Only the photos reached so far plus the next one are mounted. Mounting all
 * five would start five full-width downloads at once, competing with the first
 * paint for images most visitors scroll past before they appear. The next
 * photo is fetched while the current one is held, and the timer waits for it to
 * finish loading — a fade into a half-decoded image looks like a glitch. Once
 * mounted a photo stays mounted, so the second time round costs nothing.
 *
 * ## Reduced motion
 *
 * A visitor who asked for less motion gets the first photo, still: no cycling
 * and no push-in. Read through `useSyncExternalStore`, which reports "not
 * playing" on the server and during hydration, and follows the setting live.
 */
export default function HeroSlideshow({ slides }: { slides: readonly HeroSlide[] }) {
  const playing = React.useSyncExternalStore(
    subscribeToMotionPreference,
    () => slides.length > 1 && !window.matchMedia(REDUCED_MOTION).matches,
    () => false,
  );
  const [order] = React.useState(() => shuffledOrder(slides.length));
  const [step, setStep] = React.useState(0);
  const [loaded, setLoaded] = React.useState<ReadonlySet<number>>(() => new Set());

  const at = (k: number) => order[k % order.length];
  const current = at(step);
  const next = at(step + 1);
  const previous = step > 0 ? at(step - 1) : undefined;
  // Everything shown so far, plus the one being fetched for the next fade.
  const mounted = new Set(playing ? order.slice(0, step + 2) : [current]);

  // Advance once the hold is over — and only if the next photo has arrived.
  // If it has not, this re-runs when it does and holds for a full interval
  // from then, which is just a slightly longer look at the current photo.
  React.useEffect(() => {
    if (!playing || !loaded.has(next)) return;
    const timer = window.setTimeout(() => setStep((s) => s + 1), HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [playing, next, loaded, step]);

  const markLoaded = (index: number) =>
    setLoaded((l) => (l.has(index) ? l : new Set(l).add(index)));

  return (
    // `isolation` keeps the slides' z-index inside this box; without it the
    // current photo would stack above the scrim that follows it in `<Hero>`.
    <Box sx={{ position: 'absolute', inset: 0, isolation: 'isolate', bgcolor: 'primary.dark' }}>
      {slides.map((slide, index) => {
        if (!mounted.has(index)) return null;
        const isCurrent = index === current;
        // The outgoing photo keeps its push-in while it fades, or it would
        // snap back to scale(1) at the moment it starts to disappear.
        const isMoving = playing && (isCurrent || index === previous);
        return (
          <Box
            key={slide.src}
            aria-hidden={!isCurrent}
            sx={{
              position: 'absolute',
              inset: 0,
              opacity: isCurrent ? 1 : 0,
              // The incoming photo sits on top while it fades in.
              zIndex: isCurrent ? 1 : 0,
              transition: `opacity ${FADE_MS}ms ease-in-out`,
              animation: isMoving ? `${pushIn} ${HOLD_MS + FADE_MS}ms linear forwards` : 'none',
              willChange: playing ? 'opacity, transform' : undefined,
              '@media (prefers-reduced-motion: reduce)': { animation: 'none', transition: 'none' },
            }}
          >
            <Image
              src={slide.src}
              alt={slide.alt}
              fill
              sizes="100vw"
              style={{ objectFit: 'cover', objectPosition: slide.position }}
              {...(index === 0 ? { preload: true } : { loading: 'eager' as const })}
              onLoad={() => markLoaded(index)}
            />
          </Box>
        );
      })}
    </Box>
  );
}
