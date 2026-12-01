import Image from 'next/image';
import Box from '@mui/material/Box';
import Grid from '@mui/material/Grid';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Reveal from '@/components/landing/Reveal';
import Section from '@/components/landing/Section';
import { BRAND_ASSETS } from '@/lib/brand/assets.generated';

/**
 * A full-width brand band at the top of a public page — the middle weight
 * between the landing hero and the plain heading on `/kontakt`.
 *
 * It borrows the closing banner's surface (`<Section tone="brand">` plus the
 * same corner highlight) so the two read as one family, and is shorter than
 * the hero: no photo, no actions, just the page's name and a sentence. Use it
 * for a page that introduces something (who we are), not for one that only
 * holds a form or a document.
 *
 * `flushTop` pulls it up against the app bar the way the hero sits, which is
 * what makes it read as a splash rather than as a coloured card on the page.
 *
 * The logo tile on the right is decorative (`alt=""`): the page title beside
 * it already says where the reader is. Hidden below `md`, where it would only
 * push the title down.
 */
export default function PageSplash({
  overline,
  title,
  subtitle,
}: {
  overline?: string;
  title: string;
  subtitle?: string;
}) {
  return (
    <Section
      tone="brand"
      flushTop
      py={{ xs: 6, md: 8 }}
      sx={{ position: 'relative', overflow: 'hidden', mb: { xs: 4, md: 6 } }}
    >
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          backgroundImage:
            'radial-gradient(55% 140% at 88% 0%, rgba(255,255,255,0.24), rgba(255,255,255,0) 60%)',
        }}
      />

      <Grid container spacing={4} sx={{ position: 'relative', alignItems: 'center' }}>
        <Grid size={{ xs: 12, md: 8 }}>
          <Reveal distance={14}>
            <Stack spacing={1.5} sx={{ maxWidth: 640 }}>
              {overline ? (
                <Typography variant="overline" sx={{ letterSpacing: 1.4, opacity: 0.85 }}>
                  {overline}
                </Typography>
              ) : null}
              <Typography
                variant="h1"
                sx={{
                  fontSize: { xs: 34, md: 48 },
                  fontWeight: 700,
                  lineHeight: 1.1,
                  letterSpacing: '-0.02em',
                }}
              >
                {title}
              </Typography>
              {subtitle ? (
                <Typography variant="h6" component="p" sx={{ fontWeight: 400, opacity: 0.9 }}>
                  {subtitle}
                </Typography>
              ) : null}
            </Stack>
          </Reveal>
        </Grid>

        <Grid
          size={{ md: 4 }}
          sx={{ display: { xs: 'none', md: 'flex' }, justifyContent: 'flex-end' }}
        >
          <Box
            sx={{
              width: 176,
              height: 176,
              p: 3,
              borderRadius: 6,
              bgcolor: 'rgba(255,255,255,0.94)',
              boxShadow: '0 18px 40px rgba(10, 20, 60, 0.28)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {/* `unoptimized` for the reason `<LogoMark>` gives: a vector has nothing to optimise. */}
            <Image
              src={BRAND_ASSETS.logo.src}
              alt=""
              width={BRAND_ASSETS.logo.width}
              height={BRAND_ASSETS.logo.height}
              unoptimized
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
          </Box>
        </Grid>
      </Grid>
    </Section>
  );
}
