import type {
  PerQuestionVoiceMetric,
  RoundVoiceSummary,
  VoiceMetricsAggregate,
} from '../types';

export interface StoredQuestionVoiceMetric {
  round: '1R' | '2R';
  question: string;
  duration_sec: number;
  speech_rate_spm: number;
  total_fillers: number;
  filler_counts: Record<string, number>;
  long_pauses_count: number;
  is_sample?: boolean;
}

type VoiceMetricsMap = Record<string, StoredQuestionVoiceMetric>;

const STORAGE_PREFIX = 'snowmine_voice_metrics_';

function getStorageKey(sessionId: string): string {
  const safe = (sessionId || 'default').trim() || 'default';
  return `${STORAGE_PREFIX}${safe}`;
}

export function getStoredVoiceMetrics(sessionId: string): VoiceMetricsMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.sessionStorage.getItem(getStorageKey(sessionId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as VoiceMetricsMap) : {};
  } catch {
    return {};
  }
}

/**
 * Save or overwrite voice metrics for a given questionId (e.g. "Q1", "Q4").
 * Re-recording the same question replaces its prior metrics instead of double-counting.
 */
export function saveQuestionVoiceMetric(
  sessionId: string,
  questionId: string,
  entry: Omit<StoredQuestionVoiceMetric, 'question'>
): VoiceMetricsMap {
  const current = getStoredVoiceMetrics(sessionId);
  const updated: VoiceMetricsMap = {
    ...current,
    [questionId]: {
      ...entry,
      question: questionId,
    },
  };
  try {
    window.sessionStorage.setItem(getStorageKey(sessionId), JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors cleanly
  }
  return updated;
}

export function clearVoiceMetricsStore(sessionId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(getStorageKey(sessionId));
  } catch {
    // Ignore storage errors
  }
}

function computeWeightedSpm(entries: StoredQuestionVoiceMetric[]): number {
  const valid = entries.filter((e) => e.speech_rate_spm > 0);
  if (valid.length === 0) return 0;
  const totalDur = valid.reduce((acc, e) => acc + Math.max(0, e.duration_sec), 0);
  if (totalDur > 0) {
    const weighted = valid.reduce(
      (acc, e) => acc + e.speech_rate_spm * Math.max(0, e.duration_sec),
      0
    );
    return Math.round(weighted / totalDur);
  }
  return Math.round(valid.reduce((acc, e) => acc + e.speech_rate_spm, 0) / valid.length);
}

function summarizeRound(entries: StoredQuestionVoiceMetric[]): RoundVoiceSummary {
  return {
    question_count: entries.length,
    speech_rate_spm: computeWeightedSpm(entries),
    total_fillers: entries.reduce((acc, e) => acc + e.total_fillers, 0),
    long_pauses_count: entries.reduce((acc, e) => acc + e.long_pauses_count, 0),
  };
}

function questionSortKey(q: string): number {
  const m = q.match(/Q(\d+)/i);
  return m ? parseInt(m[1], 10) : 999;
}

export function buildVoiceMetricsAggregate(map: VoiceMetricsMap): VoiceMetricsAggregate | null {
  const entries = Object.values(map);
  if (entries.length === 0) return null;

  const mergedFillers: Record<string, number> = {};
  for (const e of entries) {
    for (const [word, count] of Object.entries(e.filler_counts || {})) {
      if (count > 0) {
        mergedFillers[word] = (mergedFillers[word] || 0) + count;
      }
    }
  }

  const r1Entries = entries.filter((e) => e.round === '1R');
  const r2Entries = entries.filter((e) => e.round === '2R');

  const byRound: NonNullable<VoiceMetricsAggregate['by_round']> = {};
  if (r1Entries.length > 0) {
    byRound['1R'] = summarizeRound(r1Entries);
  }
  if (r2Entries.length > 0) {
    byRound['2R'] = summarizeRound(r2Entries);
  }

  const perQuestion: PerQuestionVoiceMetric[] = [...entries]
    .sort((a, b) => {
      if (a.round !== b.round) return a.round === '1R' ? -1 : 1;
      return questionSortKey(a.question) - questionSortKey(b.question);
    })
    .map((e) => ({
      round: e.round,
      question: e.question,
      speech_rate_spm: e.speech_rate_spm,
      total_fillers: e.total_fillers,
      long_pauses_count: e.long_pauses_count,
    }));

  const overallSpm = computeWeightedSpm(entries);
  const totalFillers = entries.reduce((acc, e) => acc + e.total_fillers, 0);
  const longPauses = entries.reduce((acc, e) => acc + e.long_pauses_count, 0);
  const allSample = entries.every((e) => e.is_sample === true);

  return {
    is_sample: allSample,
    speech_rate_spm: overallSpm,
    speech_rate_status:
      overallSpm <= 0
        ? '측정 불가'
        : overallSpm < 280
        ? '다소 느린 편'
        : overallSpm <= 390
        ? '보통 속도'
        : '다소 빠른 편',
    total_fillers: totalFillers,
    filler_counts: mergedFillers,
    long_pauses_count: longPauses,
    by_round: byRound,
    per_question: perQuestion,
  };
}

/**
 * Aggregate all recorded per-question voice metrics into the final payload schema
 * and optionally clear sessionStorage immediately afterward.
 */
export function aggregateVoiceMetrics(
  sessionId: string,
  clearAfter = true
): VoiceMetricsAggregate | null {
  const map = getStoredVoiceMetrics(sessionId);
  const aggregate = buildVoiceMetricsAggregate(map);
  if (clearAfter) {
    clearVoiceMetricsStore(sessionId);
  }
  return aggregate;
}
