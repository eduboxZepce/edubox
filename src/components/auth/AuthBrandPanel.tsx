import Image from 'next/image';
import Link from 'next/link';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { BRAND_ASSETS } from '@/lib/brand/assets.generated';
import { SITE } from '@/lib/siteConfig';

/**
 * The brand half of the auth pages: the logo on a white tile, the name and the
 * tagline, on the brand gradient.
 *
 * The auth pages used to be a lone card on a pale backdrop — correct, but they
 * could have belonged to any product. This half is there to say whose sign-in
 * this is. It carries no controls, so nothing on it competes with the form.
 *
 * ## Layout
 *
 * `position: sticky` with a full viewport height, so on the register form —
 * the one tall enough to scroll — the panel stays in view while the form
 * column moves. Hidden below `md` by the layout; a phone gets a compact logo
 * above the card instead, because half a phone screen of gradient would push
 * the form below the fold.
 *
 * ## Colour
 *
 * Literal CSS variables, the same way `<Section tone="brand">` writes its
 * gradient (see the note there on why `alpha()` cannot be used). The logo sits
 * on a white tile rather than straight on the gradient: one of its circles is
 * the primary teal, and would vanish against a teal background.
 *
 * A Server Component — it is static markup.
 */
export default function AuthBrandPanel() {
  return (
    <Box
      sx={{
        position: 'sticky',
        top: 0,
        height: '100dvh',
        overflow: 'hidden',
        color: 'common.white',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        p: 6,
        backgroundImage:
          'linear-gradient(140deg, var(--mui-palette-primary-dark) 0%, var(--mui-palette-primary-main) 48%, var(--mui-palette-secondary-main) 115%)',
      }}
    >
      {/*
       * Two soft highlights and a few large faint rings — texture, so the half
       * does not read as one flat block of colour. Decorative only.
       */}
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          backgroundImage: [
            'radial-gradient(50% 45% at 85% 8%, rgba(255,255,255,0.22), rgba(255,255,255,0) 70%)',
            'radial-gradient(45% 40% at 10% 95%, rgba(255,255,255,0.12), rgba(255,255,255,0) 70%)',
          ].join(', '),
        }}
      />
      {[
        { size: 520, top: '-18%', left: '-22%' },
        { size: 380, top: '62%', left: '58%' },
        { size: 220, top: '8%', left: '70%' },
      ].map((ring) => (
        <Box
          key={ring.left}
          aria-hidden
          sx={{
            position: 'absolute',
            width: ring.size,
            height: ring.size,
            top: ring.top,
            left: ring.left,
            borderRadius: '50%',
            border: '1px solid rgba(255,255,255,0.16)',
            pointerEvents: 'none',
          }}
        />
      ))}

      <Stack spacing={3.5} sx={{ position: 'relative', alignItems: 'center', textAlign: 'center' }}>
        {/* The tile is the way back to the home page: auth pages have no nav. */}
        <Link href="/" aria-label={`${SITE.name} — početna stranica`}>
          <Box
            sx={{
              width: 196,
              height: 196,
              p: 3.5,
              borderRadius: 7,
              bgcolor: 'rgba(255,255,255,0.96)',
              boxShadow: '0 30px 60px -20px rgba(5, 25, 40, 0.45)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'transform 200ms ease',
              '&:hover': { transform: 'translateY(-2px)' },
              '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
            }}
          >
            <Image
              src={BRAND_ASSETS.logo.src}
              alt=""
              width={BRAND_ASSETS.logo.width}
              height={BRAND_ASSETS.logo.height}
              unoptimized
              priority
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
          </Box>
        </Link>

        <Stack spacing={1.25} sx={{ maxWidth: 420 }}>
          <Typography
            component="p"
            sx={{ fontSize: 44, fontWeight: 700, lineHeight: 1.05, letterSpacing: '-0.02em' }}
          >
            {SITE.name}
          </Typography>
          <Typography
            component="p"
            sx={{
              fontSize: 13,
              fontWeight: 600,
              letterSpacing: '0.18em',
              textTransform: 'uppercase',
              opacity: 0.85,
            }}
          >
            {SITE.tagline}
          </Typography>
        </Stack>

        <Typography variant="body1" sx={{ maxWidth: 380, opacity: 0.9 }}>
          {SITE.description}
        </Typography>
      </Stack>
    </Box>
  );
}
