import type {
  BotType,
  ChatMessage,
  DiffRow,
  ExperienceEntry,
  InterviewReport,
  InterviewSetup,
  InterviewState,
  JobAnalysis,
  JobPosting,
  ParsedCoverLetter,
  SessionInfo,
  SttResponse,
  StudentProfile,
  UserProgress,
  VoiceMetrics,
  VoiceMetricsAggregate,
  VoiceSample,
} from '../types';

const TOKEN_KEY = 'career_ai_auth_token';

export type UrlModeOverride = 'mock' | 'api' | null;

export function getUrlModeOverride(): UrlModeOverride {
  if (typeof window === 'undefined') return null;
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  if (path === '/mock' || path.startsWith('/mock/')) return 'mock';
  if (path === '/api' || path.startsWith('/api/')) return 'api';
  return null;
}

export function getStoredToken(): string {
  return sessionStorage.getItem(TOKEN_KEY) || '';
}

export function setStoredToken(token: string): void {
  if (token) {
    sessionStorage.setItem(TOKEN_KEY, token);
  } else {
    sessionStorage.removeItem(TOKEN_KEY);
  }
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const modeOverride = getUrlModeOverride();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (modeOverride) {
    headers['X-Bot-Mode-Override'] = modeOverride;
  }
  const resp = await fetch(path, { ...options, headers });
  if (!resp.ok) {
    let detail = `요청 실패 (HTTP ${resp.status})`;
    try {
      const errData = await resp.json();
      if (errData?.detail) detail = errData.detail;
    } catch {
      // ignore json parse failure
    }
    throw new Error(detail);
  }
  return resp.json() as Promise<T>;
}

export const api = {
  login: async (studentId: string, password: string): Promise<SessionInfo> => {
    const res = await apiFetch<SessionInfo>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ student_id: studentId, password }),
    });
    setStoredToken(res.token);
    return res;
  },

  getMe: () => apiFetch<SessionInfo & { files: string[] }>('/api/auth/me'),

  logout: async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setStoredToken('');
    }
  },

  saveConsent: (consented: boolean) =>
    apiFetch<{ ok: boolean; consent_given: boolean }>('/api/auth/consent', {
      method: 'POST',
      body: JSON.stringify({ consented }),
    }),

  updateStep: (payload: {
    current_step: number;
    cover_letter_stage?: string;
    cover_letter_question?: string;
    selected_materials?: string[];
    outline_confirmed?: boolean;
  }) =>
    apiFetch<{ ok: boolean; progress: UserProgress }>('/api/auth/step', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  resetProgress: () =>
    apiFetch<{ ok: boolean; progress: UserProgress; interview_state: InterviewState }>(
      '/api/auth/reset',
      { method: 'POST' }
    ),

  getSchoolProfile: () =>
    apiFetch<{ profile: StudentProfile; is_mock: boolean; notice: string }>('/api/school/profile'),

  buildResume: (payload: {
    include_basic_info: boolean;
    scholarship_ids: string[];
    award_ids: string[];
    extracurricular_ids: string[];
    volunteer_ids: string[];
  }) =>
    apiFetch<{ filename: string; content: string; archived_previous: string | null }>(
      '/api/school/build-resume',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  getJobs: () =>
    apiFetch<{
      jobs: JobPosting[];
      selected_job_id: string | null;
      is_mock: boolean;
      notice: string;
    }>('/api/school/jobs'),

  selectJob: (jobId: string) =>
    apiFetch<{ ok: boolean; job: JobPosting; summary_text: string }>('/api/school/jobs/select', {
      method: 'POST',
      body: JSON.stringify({ job_id: jobId }),
    }),

  listWorkspaceFiles: () =>
    apiFetch<{ files: Record<string, string>; filenames: string[]; archives: string[] }>(
      '/api/workspace/files'
    ),

  getWorkspaceFile: (filename: string) =>
    apiFetch<{
      filename: string;
      exists: boolean;
      content: string;
      latest_archive: { archive_filename: string; content: string } | null;
    }>(`/api/workspace/files/${encodeURIComponent(filename)}`),

  saveWorkspaceFile: (filename: string, content: string, createBackup = true) =>
    apiFetch<{
      ok: boolean;
      filename: string;
      content: string;
      archived_previous: string | null;
      before_content: string;
      diff: DiffRow[];
    }>(`/api/workspace/files/${encodeURIComponent(filename)}`, {
      method: 'PUT',
      body: JSON.stringify({ content, create_backup: createBackup }),
    }),

  approveDoc: (
    filename: 'experience_notes.md' | 'strengths.md' | 'resume.md' | 'job_analysis.md',
    content: string
  ) =>
    apiFetch<{ ok: boolean; filename: string; archived_previous: string | null; content: string }>(
      '/api/workspace/approve-doc',
      {
        method: 'POST',
        body: JSON.stringify({ filename, content }),
      }
    ),

  uploadWorkspaceFile: async (
    docType:
      | 'resume.md'
      | 'experience_notes.md'
      | 'job_analysis.md'
      | 'cover_letter_draft.md'
      | 'target.md'
      | 'strengths.md',
    file: File
  ): Promise<{
    ok: boolean;
    filename: string;
    original_filename: string;
    chars: number;
    archived_previous: string | null;
    content: string;
    progress: UserProgress;
  }> => {
    const token = getStoredToken();
    const modeOverride = getUrlModeOverride();
    const headers: Record<string, string> = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    if (modeOverride) {
      headers['X-Bot-Mode-Override'] = modeOverride;
    }
    const formData = new FormData();
    formData.append('doc_type', docType);
    formData.append('file', file, file.name);
    const resp = await fetch('/api/workspace/upload', {
      method: 'POST',
      headers,
      body: formData,
    });
    if (!resp.ok) {
      let detail = `파일 업로드 실패 (HTTP ${resp.status})`;
      try {
        const errData = await resp.json();
        if (errData?.detail) detail = errData.detail;
      } catch {
        // ignore json parse failure
      }
      throw new Error(detail);
    }
    return resp.json();
  },

  getSampleTemplate: (filename: string) =>
    apiFetch<{ filename: string; content: string }>(
      `/api/workspace/sample-template/${encodeURIComponent(filename)}`
    ),

  getJobAnalysis: () => apiFetch<JobAnalysis>('/api/workspace/job-analysis'),

  finalizeCoverLetter: (content: string) =>
    apiFetch<{ ok: boolean; filename: string; content: string; archived_previous: string | null }>(
      '/api/workspace/cover-letter/finalize',
      {
        method: 'POST',
        body: JSON.stringify({ content, create_backup: true }),
      }
    ),

  getParsedCoverLetter: () =>
    apiFetch<{
      ai_draft: string;
      final_draft: string;
      parsed: ParsedCoverLetter;
      experiences: ExperienceEntry[];
    }>('/api/workspace/parse-cover-letter'),

  getFileDiff: (filename: string) =>
    apiFetch<{
      filename: string;
      has_archive: boolean;
      archive_filename: string | null;
      before_content: string;
      after_content: string;
      diff: DiffRow[];
    }>(`/api/workspace/diff/${encodeURIComponent(filename)}`),

  getRevisedExample: () =>
    apiFetch<{
      before_example: string;
      after_example: string;
      diff: DiffRow[];
      note: string;
    }>('/api/workspace/revised-example'),

  getChatHistory: (botType: BotType) =>
    apiFetch<{
      bot_type: BotType;
      mode: 'Mock' | 'API';
      messages: ChatMessage[];
      interview_state: InterviewState | null;
    }>(`/api/chat/history/${botType}`),

  setupInterview: (setup: InterviewSetup) =>
    apiFetch<{ ok: boolean; interview_state: InterviewState }>('/api/chat/interview/setup', {
      method: 'POST',
      body: JSON.stringify(setup),
    }),

  resetInterview: () =>
    apiFetch<{ ok: boolean; interview_state: InterviewState }>('/api/chat/interview/reset', {
      method: 'POST',
    }),

  getVoiceSample: (roundNo: 1 | 2) =>
    apiFetch<VoiceSample>(`/api/voice/sample/${roundNo}`),

  transcribeAudio: async (formData: FormData): Promise<SttResponse> => {
    const token = getStoredToken();
    const modeOverride = getUrlModeOverride();
    const headers: Record<string, string> = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    if (modeOverride) {
      headers['X-Bot-Mode-Override'] = modeOverride;
    }
    const resp = await fetch('/api/voice/stt', {
      method: 'POST',
      headers,
      body: formData,
    });
    if (!resp.ok) {
      let detail = `음성 변환 실패 (HTTP ${resp.status})`;
      try {
        const errData = await resp.json();
        if (errData?.detail) detail = errData.detail;
      } catch {
        // ignore json parse failure
      }
      throw new Error(detail);
    }
    return resp.json() as Promise<SttResponse>;
  },

  synthesizeSpeech: async (
    payload: { text: string; round: 1 | 2; speed: number },
    signal?: AbortSignal
  ): Promise<Blob> => {
    const token = getStoredToken();
    const modeOverride = getUrlModeOverride();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    if (modeOverride) {
      headers['X-Bot-Mode-Override'] = modeOverride;
    }
    const resp = await fetch('/api/voice/tts', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal,
    });
    if (!resp.ok) {
      throw new Error(`TTS_UNAVAILABLE_${resp.status}`);
    }
    return resp.blob();
  },

  loadCheckpoint: (step: number) =>
    apiFetch<{
      ok: boolean;
      step: number;
      progress: UserProgress;
      interview_state: InterviewState;
    }>(`/api/demo/load-checkpoint/${step}`, { method: 'POST' }),
};

export interface StreamCallbacks {
  onMeta?: (meta: { mode: 'Mock' | 'API'; interview_state?: InterviewState | null }) => void;
  onDelta: (chunk: string) => void;
  onDone: (payload: {
    full_text: string;
    mode: 'Mock' | 'API';
    progress?: UserProgress;
    interview_state?: InterviewState | null;
    pending_approval?: {
      filename: 'experience_notes.md' | 'strengths.md' | 'job_analysis.md';
      content: string;
    } | null;
    interview_report?: InterviewReport | null;
    meta?: Record<string, unknown>;
  }) => void;
  onError: (message: string) => void;
}

export async function streamChat(
  body: {
    bot_type: BotType;
    message: string;
    sub_mode?: string;
    cover_letter_step?: string;
    voice_metrics?: VoiceMetrics | VoiceMetricsAggregate;
    action?: string;
  },
  callbacks: StreamCallbacks
): Promise<void> {
  const token = getStoredToken();
  const modeOverride = getUrlModeOverride();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
  if (modeOverride) {
    headers['X-Bot-Mode-Override'] = modeOverride;
  }
  const resp = await fetch('/api/chat/stream', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (!resp.ok || !resp.body) {
    let detail = `챗봇 요청 실패 (HTTP ${resp.status})`;
    try {
      const err = await resp.json();
      if (err?.detail) detail = err.detail;
    } catch {
      // ignore
    }
    callbacks.onError(detail);
    return;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split('\n\n');
    buffer = parts.pop() || '';

    for (const part of parts) {
      const line = part.trim();
      if (!line.startsWith('data:')) continue;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr) continue;
      try {
        const evt = JSON.parse(jsonStr);
        if (evt.type === 'meta') {
          callbacks.onMeta?.(evt);
        } else if (evt.type === 'delta') {
          callbacks.onDelta(evt.content || '');
        } else if (evt.type === 'done') {
          callbacks.onDone(evt);
        } else if (evt.type === 'error') {
          callbacks.onError(evt.message || '챗봇 API 호출 중 오류가 발생했습니다.');
        }
      } catch {
        // ignore partial json
      }
    }
  }
}
