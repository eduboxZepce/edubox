import Alert from '@mui/material/Alert';
import Container from '@mui/material/Container';
import ContentCard from '@/components/layout/ContentCard';
import PageSplash from '@/components/layout/PageSplash';
import MarkdownContent from '@/components/markdown/MarkdownContent';
import { getLegalDocument } from '@/lib/server/legal';
import { SITE } from '@/lib/siteConfig';
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata({
  title: 'O nama',
  description: `Ko stoji iza platforme ${SITE.name}: organizacija koja ju je razvila, njena misija, čime se bavi i kako je možeš kontaktirati.`,
  path: '/o-nama',
});

/**
 * "O nama" — who runs the platform.
 *
 * The text is the `about` row of `legal_documents` (migration 0040), edited at
 * `/admin/settings/legal` beside the terms and privacy policy, so correcting it
 * needs no deploy. It reads on the server like `<LegalDocumentPage>` does, so
 * the text is in the initial HTML for crawlers and for readers without
 * JavaScript.
 *
 * Unlike the legal pages it opens with a `<PageSplash>`: this page introduces
 * the organisation rather than holding an agreement, so it gets more presence
 * than a plain heading — but less than the landing hero.
 *
 * The splash title comes from the document, so renaming the page in the admin
 * editor renames it here; the subtitle is the platform's own description from
 * `brand/config.ts`.
 */
export default async function AboutPage() {
  const document = await getLegalDocument('about');
  const empty = !document || document.content.trim() === '';

  return (
    <>
      <PageSplash
        overline={SITE.name}
        title={document?.title ?? 'O nama'}
        subtitle={SITE.description}
      />

      <Container maxWidth="md" disableGutters>
        {empty ? (
          <Alert severity="info">
            Ova stranica još nije objavljena. Do tada nas možeš pitati sve što te zanima putem
            kontakt stranice.
          </Alert>
        ) : (
          <ContentCard>
            <MarkdownContent content={document.content} />
          </ContentCard>
        )}
      </Container>
    </>
  );
}
