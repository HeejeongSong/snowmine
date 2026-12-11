export type BotType = 'experience' | 'cover_letter' | 'interview';

export interface BotModes {
  experience: 'Mock' | 'API';
  cover_letter: 'Mock' | 'API';
  interview: 'Mock' | 'API';
}

export interface UserProgress {
  current_step: number;
  selected_job_id: string | null;
  job_analysis_confirmed?: boolean;
  job_analysis_job_id?: string | null;
  cover_letter_stale?: boolean;
  consent_given: boolean;
  cover_letter_stage: string;
  cover_letter_question: string;
  selected_materials: string[];
  outline_confirmed: boolean;
  strengths_confirmed: boolean;
  experience_turn: number;
  coach_b_question_turn: number;
  has_started: boolean;
}

export interface JobAnalysisItem {
  id: string;
  name: string;
  weight: string;
  evidence: string;
  question: string;
}

export interface JobAnalysis {
  items: JobAnalysisItem[];
  unverified_items: string[];
  parse_success: boolean;
  raw_text: string;
  job_id: string | null;
  selected_job_id: string | null;
  confirmed: boolean;
  cover_letter_stale: boolean;
}

export interface InterviewSetup {
  target_role: string;
  key_requirements: string[];
  hardest_experience: string;
}

export interface VoiceMetrics {
  speech_rate_spm: number;
  speech_rate_status?: string;
  total_fillers: number;
  filler_counts: Record<string, number>;
  long_pauses_count: number;
  filler_timestamps_sec?: Array<{ word: string; time: number }>;
  is_sample?: boolean;
}

export interface RoundVoiceSummary {
  question_count: number;
  speech_rate_spm: number;
  total_fillers: number;
  long_pauses_count: number;
}

export interface PerQuestionVoiceMetric {
  round: '1R' | '2R';
  question: string;
  speech_rate_spm: number;
  total_fillers: number;
  long_pauses_count: number;
}

export interface VoiceMetricsAggregate extends VoiceMetrics {
  is_sample: boolean;
  by_round?: {
    '1R'?: RoundVoiceSummary;
    '2R'?: RoundVoiceSummary;
  };
  per_question?: PerQuestionVoiceMetric[];
}

export interface SttWord {
  word: string;
  start: number;
  end: number;
}

export interface SttResponse {
  transcript: string;
  duration_sec: number;
  words: SttWord[];
  voice_metrics: VoiceMetrics;
}

export interface VoiceSample {
  sample_id: string;
  round: number;
  target_question: string;
  raw_transcript_verbatim: string;
  audio_duration_sec: number;
  voice_metrics: VoiceMetrics;
  is_sample: boolean;
  notice: string;
}

export interface StructuredFeedback {
  setup_text: string;
  r1_good: string[];
  weak_cards: Array<{
    title: string;
    q_no: string;
    weakness_type: string;
    diagnosis: string;
    evidence: string;
  }>;
  edit_candidates: Array<{
    header: string;
    file: string;
    location: string;
    point: string;
  }>;
  retry_questions: string[];
  voice_summary: string;
  needs_verification: string[];
}

export interface InterviewReport {
  parse_success: boolean;
  interview_log_md: string;
  interview_feedback_md: string;
  raw_output: string;
  structured: StructuredFeedback | null;
}

export interface InterviewState {
  status: 'not_started' | 'setup_done' | 'round1' | 'round1_done' | 'round2' | 'completed';
  round: 1 | 2;
  question_no: number;
  followup_count: number;
  intensity: string;
  setup: InterviewSetup | null;
  voice_metrics_log: VoiceMetrics[];
  voice_metrics_summary?: VoiceMetricsAggregate | null;
  raw_final_output: string;
  parsed_feedback: InterviewReport | null;
}

export interface SessionInfo {
  token: string;
  student_id: string;
  student_name: string;
  department: string;
  bot_modes: BotModes;
  has_saved_progress: boolean;
  saved_step?: number;
  progress?: UserProgress;
  interview_state?: InterviewState;
}

export interface StudentProfile {
  student_id: string;
  last_synced_at: string;
  source_system: string;
  basic_info: {
    name: string;
    phone: string;
    email: string;
    department: string;
    double_major: string;
    grade: number;
    semester: number;
    status: string;
    expected_graduation: string;
  };
  scholarships: Array<{
    id: string;
    semester: string;
    name: string;
    organization: string;
    checked_default: boolean;
  }>;
  awards_and_penalties: Array<{
    id: string;
    type: string;
    date: string | null;
    title: string;
    issuer: string | null;
    team_size?: number;
    note?: string;
    checked_default: boolean;
  }>;
  extracurricular: Array<{
    id: string;
    period: string;
    title: string;
    organization: string;
    hours: number;
    status: string;
    checked_default: boolean;
  }>;
  volunteer: Array<{
    id: string;
    period: string;
    title: string;
    organization: string;
    hours: number;
    status: string;
    checked_default: boolean;
  }>;
}

export interface JobPosting {
  job_id: string;
  company: string;
  position: string;
  employment_type: string;
  location: string;
  deadline: string;
  source_type: 'json' | 'image';
  image_path?: string;
  poster_url?: string;
  original_url?: string;
  tags: string[];
  note?: string;
  detail: {
    role: string;
    responsibilities: string[];
    qualifications: string[];
    preferred: string[];
    documents: string[];
    process: string;
  };
}

export interface ChatMessage {
  id?: number;
  role: 'user' | 'assistant';
  content: string;
  meta?: Record<string, unknown>;
  created_at?: string;
}

export interface ParsedCoverLetter {
  body: string;
  has_feedback_block: boolean;
  evidence_rows: Array<{
    sentence_start: string;
    evidence: string;
    category: string;
    experience_ids: string[];
  }>;
  unverified_causal: Array<{
    quote: string;
    reason: string;
    action: string;
    raw: string;
  }>;
  needs_verification: string[];
}

export interface ExperienceEntry {
  id: string;
  header: string;
  title: string;
  body: string;
  needs_check: boolean;
}

export interface DiffRow {
  type: 'equal' | 'replace' | 'delete' | 'insert';
  before_no: number | null;
  before: string;
  after_no: number | null;
  after: string;
}
