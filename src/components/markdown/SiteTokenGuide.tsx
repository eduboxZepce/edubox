'use client';

import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { SITE_TOKENS } from '@/lib/siteTokens';
import { toast } from '@/store/useToastStore';

type TokenKey = keyof typeof SITE_TOKENS;

/**
 * What each placeholder stands for, in words an admin recognises. Typed as a
 * full record over the token keys, so adding a token to `siteTokens.ts`
 * without describing it here fails to compile.
 */
const LABELS: Record<TokenKey, string> = {
  'site.name': 'Puni naziv platforme',
  'site.shortName': 'Kratki naziv platforme',
  'site.url': 'Adresa stranice (s https://)',
  'site.host': 'Adresa stranice (bez https://)',
  'site.domain': 'Domena',
  'contact.email': 'Kontakt email',
  'contact.phone': 'Kontakt telefon',
  'company.legalName': 'Naziv pravnog lica',
  'company.address': 'Adresa pravnog lica',
  'company.idNumber': 'ID broj',
};

/**
 * The `{{placeholder}}` reference shown under the page-content editor.
 *
 * It used to be one run-on caption ("{{site.name}} → … · {{site.url}} → …"),
 * which was hard to scan and offered nothing to copy from. A table lines up
 * name, placeholder and current value, and each row copies the placeholder —
 * the thing that goes *into* the text. Copying the value instead would paste
 * a literal that no longer follows `brand/config.ts`, which defeats the point
 * of the placeholder.
 *
 * The values are read from `SITE_TOKENS`, the same map `<MarkdownContent>`
 * fills them from, so the right-hand column is exactly what the page renders.
 */
export default function SiteTokenGuide() {
  async function copy(token: string) {
    try {
      await navigator.clipboard.writeText(token);
      toast.success(`Kopirano: ${token}`);
    } catch {
      // Clipboard access can be refused (permissions, insecure origin). The
      // placeholder is on screen and selectable, so this is a nudge.
      toast.info('Kopiranje nije dozvoljeno — označi oznaku i kopiraj je ručno.');
    }
  }

  return (
    <Stack spacing={1}>
      <Stack spacing={0.25}>
        <Typography variant="subtitle2">Oznake za podatke platforme</Typography>
        <Typography variant="body2" color="text.secondary">
          Umjesto da podatke prepisujete, umetnite oznaku — pri prikazu se zamjenjuje trenutnom
          vrijednošću, pa tekst ostaje tačan i kada se podaci promijene.
        </Typography>
      </Stack>

      <TableContainer component={Paper} variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Podatak</TableCell>
              <TableCell>Oznaka</TableCell>
              <TableCell>Prikazuje se kao</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {(Object.entries(SITE_TOKENS) as [TokenKey, string][]).map(([key, value]) => {
              const token = `{{${key}}}`;
              return (
                <TableRow key={key} hover>
                  <TableCell sx={{ color: 'text.secondary' }}>{LABELS[key]}</TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
                      <Box
                        component="code"
                        sx={{
                          fontFamily: 'monospace',
                          fontSize: 13,
                          px: 0.75,
                          py: 0.25,
                          borderRadius: 1,
                          bgcolor: 'action.hover',
                        }}
                      >
                        {token}
                      </Box>
                      <Tooltip title="Kopiraj oznaku">
                        <IconButton
                          size="small"
                          aria-label={`Kopiraj oznaku ${token}`}
                          onClick={() => void copy(token)}
                        >
                          <ContentCopyRoundedIcon fontSize="inherit" />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </TableCell>
                  <TableCell sx={{ wordBreak: 'break-word' }}>
                    {value || (
                      <Typography component="span" variant="body2" color="text.disabled">
                        (prazno)
                      </Typography>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
    </Stack>
  );
}
