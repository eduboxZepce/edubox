'use client';

import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import ContentCard from '@/components/layout/ContentCard';
import EmptyState from '@/components/feedback/EmptyState';
import DataTable, { type DataTableColumn } from '@/components/data/DataTable';
import StatusChip from '@/components/data/StatusChip';
import { formatDate, pluralBs } from '@/lib/format';
import { quizResultStatus } from '@/lib/status';
import type { CourseStats } from '@/lib/schemas/courses.schema';

type StudentRow = CourseStats['students'][number];
type QuizResult = StudentRow['quiz_results'][number];

/**
 * "Rezultati kvizova": one row per enrolled polaznik, one column per module
 * that has a quiz. Presentational — takes the course stats, fetches nothing.
 *
 * The contract requires staff to see quiz results, which is why this exists.
 * Attempts have been stored only since migration 0041, so a pass can arrive
 * with no attempts behind it: that is a pass from before scores were kept, and
 * it says so rather than reading as "never tried".
 */
export default function QuizResultsTable({ stats }: { stats: CourseStats }) {
  // Numbered by position, as everywhere else modules are listed — `order` can
  // have gaps after a module is deleted.
  const quizModules = stats.modules
    .map((m, index) => ({ ...m, position: index + 1 }))
    .filter((m) => m.has_quiz);

  const columns: DataTableColumn<StudentRow>[] = [
    {
      id: 'student',
      header: 'Polaznik',
      cell: (s) => (
        <Stack spacing={0.25}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {s.full_name ?? 'Nepoznat korisnik'}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {s.email ?? '—'}
          </Typography>
        </Stack>
      ),
    },
    ...quizModules.map((m): DataTableColumn<StudentRow> => ({
      id: m.id,
      header: (
        <Stack spacing={0.25}>
          <span>
            {m.position}. {m.title}
          </span>
          {m.passing_score !== null ? (
            // The head row is uppercase; the threshold is a note, not a title.
            <Typography variant="caption" color="text.secondary" sx={{ textTransform: 'none' }}>
              prag {m.passing_score} %
            </Typography>
          ) : null}
        </Stack>
      ),
      cell: (s) => <ResultCell result={s.quiz_results.find((r) => r.module_id === m.id)} />,
    })),
  ];

  return (
    <ContentCard
      title="Rezultati kvizova"
      description="Najbolji rezultat i broj pokušaja po polazniku"
      disablePadding
    >
      {quizModules.length === 0 ? (
        <EmptyState
          title="Ova obuka nema kvizova"
          description="Kada nekom modulu dodate kviz, rezultati polaznika pojavit će se ovdje."
        />
      ) : stats.students.length === 0 ? (
        <EmptyState
          title="Još nema rezultata"
          description="Rezultati će se pojaviti kada upisani polaznici urade kviz."
        />
      ) : (
        <DataTable<StudentRow>
          rows={stats.students}
          getRowId={(s) => s.student_id}
          columns={columns}
        />
      )}
    </ContentCard>
  );
}

function ResultCell({ result }: { result: QuizResult | undefined }) {
  if (!result || (!result.passed && result.attempts === 0)) {
    return (
      <Typography variant="body2" color="text.disabled">
        —
      </Typography>
    );
  }

  // Passed before attempts were recorded: no score exists to show.
  const caption =
    result.attempts === 0
      ? 'bez evidencije bodova'
      : `${result.best_score} % · ${result.attempts} ${pluralBs(result.attempts, 'pokušaj', 'pokušaja', 'pokušaja')}`;

  const content = (
    <Stack spacing={0.5} sx={{ alignItems: 'flex-start' }}>
      <StatusChip {...quizResultStatus(result.passed)} />
      <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
        {caption}
      </Typography>
    </Stack>
  );

  return result.last_attempt_at ? (
    <Tooltip title={`Zadnji pokušaj: ${formatDate(result.last_attempt_at)}`} placement="top-start">
      {content}
    </Tooltip>
  ) : (
    content
  );
}
