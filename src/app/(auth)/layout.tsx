import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AuthBackdrop from '@/components/auth/AuthBackdrop';
import AuthBrandPanel from '@/components/auth/AuthBrandPanel';
import AnimatedLogo from '@/components/brand/AnimatedLogo';
import { SITE } from '@/lib/siteConfig';

/**
 * Chrome for the auth pages: the form on one half, the brand on the other,
 * and deliberately no nav bar.
 *
 * Signing in is a single-purpose screen — offering links away from it is how
 * you lose someone mid-task — which is exactly why these pages could not share
 * a layout with the marketing side. See the note in `(marketing)/layout.tsx`.
 *
 * The shell lives here rather than in `<AuthCard>` so that a page in this
 * group gets it for free, the same way a marketing page gets the header.
 * `AuthCard` is just the card.
 *
 * ## Two halves
 *
 * From `md` up the screen splits evenly: the form column (the card centred on
 * `<AuthBackdrop>`, a brand-tinted wash with drifting circles) and
 * `<AuthBrandPanel>` — logo, name and tagline on the brand gradient. The lone
 * card on a pale page was correct but anonymous; the panel says whose sign-in
 * this is. Below `md` the panel is dropped and a small animated mark sits above
 * the card instead, so a phone keeps the form above the fold and still shows the
 * brand.
 *
 * `minWidth: 0` on the form column lets the grid track shrink below the
 * card's intrinsic width rather than overflowing.
 *
 * ## The legal links
 *
 * No nav, but a quiet footer with the terms and privacy policy: someone
 * creating an account is exactly who should be able to read them, and every
 * public page links to the privacy policy.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <Box
      sx={{
        minHeight: '100dvh',
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
      }}
    >
      <Box
        sx={{
          position: 'relative',
          overflow: 'hidden',
          minWidth: 0,
          minHeight: '100dvh',
          display: 'grid',
          placeItems: 'center',
          // Logo, card and legal links packed together in the middle, rather
          // than the grid rows splitting the column height between them.
          alignContent: 'center',
          p: 2,
        }}
      >
        <AuthBackdrop />

        {/*
          Phones only — from `md` the brand panel carries the identity. The same
          animated mark as the panel, smaller, on a white disc that links home.
        */}
        {/* MUI's Link, not `component={NextLink}`: this layout is a Server
            Component, and that would pass a function across the RSC boundary. */}
        <Link
          href="/"
          underline="none"
          color="text.primary"
          aria-label={`${SITE.name} — početna stranica`}
          sx={{
            position: 'relative',
            zIndex: 1,
            mb: 2.5,
            display: { xs: 'flex', md: 'none' },
            alignItems: 'center',
            gap: 1.25,
          }}
        >
          <Box
            sx={{
              width: 56,
              aspectRatio: '1',
              borderRadius: '50%',
              bgcolor: 'common.white',
              display: 'grid',
              placeItems: 'center',
              boxShadow: '0 10px 24px -12px rgb(20 30 70 / 0.35)',
            }}
          >
            {/* 38 px across: too small for the icons in the blossoms. */}
            <AnimatedLogo details={false} sx={{ width: '68%', aspectRatio: '1' }} />
          </Box>
          <Typography variant="h5" component="span">
            {SITE.shortName}
          </Typography>
        </Link>

        {/* Above the backdrop. */}
        <Box
          component="main"
          sx={{
            position: 'relative',
            zIndex: 1,
            width: '100%',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          {children}
        </Box>

        <Stack
          component="footer"
          direction="row"
          spacing={2}
          sx={{ position: 'relative', zIndex: 1, mt: 2, justifyContent: 'center' }}
        >
          <Link href="/uvjeti-koristenja" variant="caption" color="text.secondary">
            Uvjeti korištenja
          </Link>
          <Link href="/politika-privatnosti" variant="caption" color="text.secondary">
            Politika privatnosti
          </Link>
        </Stack>
      </Box>

      <Box sx={{ display: { xs: 'none', md: 'block' } }}>
        <AuthBrandPanel />
      </Box>
    </Box>
  );
}
