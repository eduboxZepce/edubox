'use client';

import Box from '@mui/material/Box';
import { keyframes, type SxProps, type Theme } from '@mui/material/styles';
import { BRAND_ASSETS } from '@/lib/brand/assets.generated';

/**
 * The logo, built up shape by shape, then left gently alive.
 *
 * ## How it stays generic
 *
 * Nothing here knows this client's logo is a tree. `npm run brand` inlines
 * `brand/logo.svg` and tags every shape with its position (`--i`) and
 * `pathLength="1"` (see the generator). The CSS below then applies one rule
 * per *kind* of shape, staggered by `--i`:
 *
 * - **stroked shapes draw on** — with every outline normalised to length 1,
 *   `stroke-dasharray: 1` plus an offset animating 1 → 0 traces it from its
 *   first point, whatever its real length;
 * - **circles and ellipses pop** out of their own centre with an overshoot;
 * - **any other filled shape grows** up from its base.
 *
 * After the build, circles bob slightly, each on its own phase, so the mark
 * reads as alive rather than as a looping GIF. The order of the shapes in the
 * SVG is the only lever: for the tree that is roots → trunk → branches →
 * blossoms, which is why `brand/logo.svg` lists them bottom-up.
 *
 * ## Rendering and motion
 *
 * Pure CSS: it runs from the server HTML, before hydration, and costs no
 * JavaScript per frame. Only `transform`, `opacity` and `stroke-dashoffset`
 * animate. Under `prefers-reduced-motion` every animation is switched off and
 * the finished mark is shown as is — the dash pattern then covers each whole
 * outline, so nothing is left half-drawn.
 *
 * Decorative (`aria-hidden`): wherever it appears, the brand name is already
 * on the page.
 */

/** A stroke being drawn from its first point. */
const draw = keyframes`
  from { stroke-dashoffset: 1; }
  to   { stroke-dashoffset: 0; }
`;

/** A blossom popping open, overshooting a little before it settles. */
const pop = keyframes`
  0%   { opacity: 0; transform: scale(0); }
  60%  { opacity: 1; transform: scale(1.18); }
  80%  { transform: scale(0.94); }
  100% { opacity: 1; transform: scale(1); }
`;

/** A filled shape rising from its base. */
const grow = keyframes`
  from { opacity: 0; transform: scaleY(0); }
  to   { opacity: 1; transform: scaleY(1); }
`;

/** The idle motion once the mark is built. In user units, so it scales with the mark. */
const float = keyframes`
  from { transform: translateY(0); }
  to   { transform: translateY(-2.2px); }
`;

/** Gap between consecutive shapes starting, and the pause before the first. */
const STEP_MS = 120;
const START_MS = 350;

/** When the last shape has finished, so the idle motion starts after the build. */
const BUILT_MS = START_MS + BRAND_ASSETS.animatedLogo.shapes * STEP_MS + 700;

const SHAPE = '& svg [style*="--i"]';
const STROKED = [
  '& svg [stroke]:not([stroke="none"])[style*="--i"]',
  '& svg [stroke]:not([stroke="none"]) [style*="--i"]',
].join(', ');
const ROUND = '& svg circle[style*="--i"], & svg ellipse[style*="--i"]';

export default function AnimatedLogo({ sx }: { sx?: SxProps<Theme> }) {
  return (
    <Box
      aria-hidden
      // Trusted markup: generated at build time from `brand/logo.svg`, a file
      // in this repository — never from user input.
      dangerouslySetInnerHTML={{ __html: BRAND_ASSETS.animatedLogo.svg }}
      sx={[
        {
          display: 'block',
          lineHeight: 0,
          '& svg': { width: '100%', height: '100%', overflow: 'visible' },

          [SHAPE]: {
            transformBox: 'fill-box',
            transformOrigin: '50% 100%',
            animation: `${grow} 600ms cubic-bezier(0.2, 0.8, 0.2, 1) both`,
            animationDelay: `calc(var(--i) * ${STEP_MS}ms + ${START_MS}ms)`,
          },
          [STROKED]: {
            strokeDasharray: 1,
            animation: `${draw} 650ms cubic-bezier(0.45, 0, 0.2, 1) both`,
            animationDelay: `calc(var(--i) * ${STEP_MS}ms + ${START_MS}ms)`,
          },
          [ROUND]: {
            transformOrigin: '50% 50%',
            // The pop, then — once the whole mark is built — the idle bob. Each
            // circle's phase is offset by its index, so they never move in step.
            animation: `${pop} 620ms cubic-bezier(0.3, 0.7, 0.4, 1) both, ${float} 2.8s ease-in-out infinite alternate`,
            animationDelay: `calc(var(--i) * ${STEP_MS}ms + ${START_MS}ms), calc(${BUILT_MS}ms + var(--i) * 370ms)`,
          },

          '@media (prefers-reduced-motion: reduce)': {
            [`${SHAPE}, ${STROKED}, ${ROUND}`]: { animation: 'none' },
          },
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    />
  );
}
