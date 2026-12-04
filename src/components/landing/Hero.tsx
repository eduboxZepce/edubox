// components/landing/Hero.tsx
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Container from '@mui/material/Container';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AnimatedLogo from '@/components/brand/AnimatedLogo';
import HeroSlideshow from '@/components/landing/HeroSlideshow';
import Reveal from '@/components/landing/Reveal';
import { MARKETING_BLEED } from '@/components/layout/marketingGutter';
import { BRAND_ASSETS } from '@/lib/brand/assets.generated';

/**
 * Hero section for the landing page — the first thing a visitor sees.
 *
 * ## The photos carry it
 *
 * The photos from `brand/hero/` cross-fade behind the copy — the first one
 * fixed, the rest in a random order per visit; `<HeroSlideshow>` explains the
 * choices. Every one is picked (and given a focal point in `brand/config.ts`)
 * so its subject sits right of centre, where the scrim has faded out.
 *
 * The copy used to sit in a large white card that, together with a second
 * panel for the animated logo, covered most of the photograph. Now the photo
 * fills the hero edge to edge and the copy sits directly on it, as a compact
 * block on the left: the animated mark, the headline, one sentence, two
 * buttons. Nothing else — the overline and the row of reassurances were cut,
 * because every one of those promises is made again further down the page,
 * and here they cost the picture its space.
 *
 * ## Legibility without a card
 *
 * White text on a bright photo needs help, and the help is a scrim in the
 * brand's own dark teal: strong behind the copy, gone well before the middle,
 * so the right half of the photo is untouched. Below `md` the copy takes the
 * full width, so the scrim covers it all, weighted to the bottom where the
 * text sits. Written as `rgb(var(--…Channel) / a)` — the CSS-variable form
 * `<Section>` explains — so it follows the palette.
 *
 * The logo keeps a small white disc: the mark has teal and blue in it and
 * would sink into a teal scrim without one.
 *
 * ## Why it bleeds
 *
 * `(marketing)/layout.tsx` pads `<main>`, which left the hero as a floating
 * rectangle with a white margin on three sides — the shape of a mistake rather
 * than of a decision. It cancels that padding on the sides *and* the top, so
 * it runs edge to edge and butts straight up against the app bar. It does this
 * directly instead of through `<Section>` because it is the one section whose
 * surface is a photograph rather than a colour.
 *
 * Used once, at the top of `(marketing)/page.tsx`.
 */
export default function Hero() {
  return (
    <Box
      sx={{
        position: 'relative',
        mx: MARKETING_BLEED,
        mt: MARKETING_BLEED,
        borderTop: 3,
        borderColor: 'primary.main',
        minHeight: { xs: 560, md: 640 },
        display: 'flex',
        alignItems: { xs: 'flex-end', md: 'center' },
        overflow: 'hidden',
        color: 'common.white',
      }}
    >
      <HeroSlideshow slides={BRAND_ASSETS.heroImages} />

      {/* The scrim: dark brand teal behind the copy, clear across the right half. */}
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          inset: 0,
          backgroundImage: {
            xs: 'linear-gradient(0deg, rgb(var(--mui-palette-primary-darkChannel) / 0.92) 0%, rgb(var(--mui-palette-primary-darkChannel) / 0.7) 55%, rgb(var(--mui-palette-primary-darkChannel) / 0.15) 100%)',
            md: 'linear-gradient(90deg, rgb(var(--mui-palette-primary-darkChannel) / 0.9) 0%, rgb(var(--mui-palette-primary-darkChannel) / 0.62) 32%, rgb(var(--mui-palette-primary-darkChannel) / 0) 58%)',
          },
        }}
      />

      <Container maxWidth="lg" sx={{ position: 'relative', zIndex: 1, py: { xs: 6, md: 9 } }}>
        <Stack spacing={{ xs: 2.5, md: 3 }} sx={{ maxWidth: 540 }}>
          <Box
            sx={{
              // Large enough that the icons in the blossoms read (about 20 px circles at md).
              width: { xs: 108, md: 148 },
              aspectRatio: '1',
              borderRadius: '50%',
              bgcolor: 'common.white',
              display: 'grid',
              placeItems: 'center',
              boxShadow: '0 18px 40px -16px rgba(0, 0, 0, 0.45), 0 0 0 8px rgba(255,255,255,0.16)',
            }}
          >
            <AnimatedLogo sx={{ width: '70%', aspectRatio: '1' }} />
          </Box>

          <Reveal distance={18} delay={150}>
            <Stack spacing={2}>
              <Typography
                variant="h1"
                sx={{
                  fontSize: { xs: 34, md: 52 },
                  lineHeight: 1.08,
                  letterSpacing: '-0.025em',
                  fontWeight: 700,
                  textShadow: '0 2px 24px rgba(0,0,0,0.18)',
                }}
              >
                Uči svojim tempom. Napreduj uz stvarnu povratnu informaciju.
              </Typography>

              <Typography
                variant="h6"
                component="p"
                sx={{ fontWeight: 400, opacity: 0.9, maxWidth: 460 }}
              >
                Online obuke s pregledom zadataka od predavača i certifikatom na kraju.
              </Typography>
            </Stack>
          </Reveal>

          <Reveal distance={18} delay={300}>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ pt: 0.5 }}>
              {/* Same pair as the closing banner: one solid ask, one ghost escape hatch. */}
              <Button
                href="/register"
                variant="contained"
                size="large"
                endIcon={<ArrowForwardRoundedIcon />}
                sx={{
                  bgcolor: 'common.white',
                  color: 'primary.main',
                  '&:hover': { bgcolor: 'common.white', filter: 'brightness(0.94)' },
                }}
              >
                Registriraj se
              </Button>
              <Button
                href="/courses"
                variant="outlined"
                size="large"
                sx={{
                  color: 'inherit',
                  borderColor: 'rgba(255,255,255,0.6)',
                  '&:hover': { borderColor: 'common.white', bgcolor: 'rgba(255,255,255,0.12)' },
                }}
              >
                Pregledaj obuke
              </Button>
            </Stack>
          </Reveal>
        </Stack>
      </Container>
    </Box>
  );
}
