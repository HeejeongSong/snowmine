import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Edit3,
  FileText,
  FolderUp,
  Loader2,
  Save,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../api/client';

export type AttachableDocType =
  | 'resume.md'
  | 'experience_notes.md'
  | 'job_analysis.md'
  | 'cover_letter_draft.md'
  | 'target.md';

interface DocSlotMeta {
  docType: AttachableDocType;
  title: string;
  usedIn: string;
  description: string;
  optional?: boolean;
}

const DOC_SLOTS: DocSlotMeta[] = [
  {
    docType: 'resume.md',
    title: '이력서',
    usedIn: '1 · 3 · 4단계',
    description: '학력·장학·수상·비교과·봉사 이력 (경험 발굴·자소서·면접 API에 주입)',
  },
  {
    docType: 'experience_notes.md',
    title: '경험 원장 (E01, E02...)',
    usedIn: '3 · 4단계',
    description: '사실 단위로 정리된 경험 기록 (강점 분석·팩트 추적 자소서·면접 검증의 핵심 근거)',
  },
  {
    docType: 'job_analysis.md',
    title: '공고 역량 분석 (J01~J06)',
    usedIn: '3 · 4단계',
    description: '지원 공고 핵심 역량 분석표 (첨부 시 즉시 승인 처리되어 3·4단계 API 호출이 열립니다)',
  },
  {
    docType: 'cover_letter_draft.md',
    title: '최종 자기소개서',
    usedIn: '4단계 모의면접',
    description: '확정된 자기소개서 본문 (모의면접 1R/2R 챗봇의 팩트 검증 질문 기준 문서)',
  },
  {
    docType: 'target.md',
    title: '채용 공고 원문 (선택)',
    usedIn: '2 · 3 · 4단계',
    description: 'SNOWISE 샘플 공고 대신 직접 준비한 채용 공고 텍스트를 사용할 때 첨부하세요',
    optional: true,
  },
];

function inferDocTypeFromFilename(filename: string): AttachableDocType | null {
  const lower = filename.toLowerCase();
  if (lower.includes('experience') || lower.includes('경험')) return 'experience_notes.md';
  if (lower.includes('job_analysis') || lower.includes('역량') || lower.includes('분석')) {
    return 'job_analysis.md';
  }
  if (lower.includes('cover') || lower.includes('자소서') || lower.includes('자기소개')) {
    return 'cover_letter_draft.md';
  }
  if (lower.includes('resume') || lower.includes('이력서')) return 'resume.md';
  if (lower.includes('target') || lower.includes('posting') || lower.includes('공고')) {
    return 'target.md';
  }
  return null;
}

interface StepFilterConfig {
  title: string;
  subtitle: string;
  docTypes: AttachableDocType[];
  optionalInStep?: AttachableDocType[];
}

const STEP_FILTER_CONFIG: Record<1 | 2 | 3 | 4, StepFilterConfig> = {
  1: {
    title: '1단계 · 경험 발굴 챗봇 문서 첨부',
    subtitle: '경험 발굴 챗봇(A) API 호출에 필요한 이력서(resume.md)를 첨부하세요.',
    docTypes: ['resume.md', 'experience_notes.md'],
    optionalInStep: ['experience_notes.md'],
  },
  2: {
    title: '2단계 · 공고 역량 분석 문서 첨부',
    subtitle: '공고 원문(target.md)으로 역량 분석을 실행하거나, 완성된 분석표(job_analysis.md)를 바로 첨부할 수 있습니다.',
    docTypes: ['target.md', 'job_analysis.md'],
    optionalInStep: ['job_analysis.md'],
  },
  3: {
    title: '3단계 · 강점·자소서 코치 문서 첨부',
    subtitle: '작성 코치(B) API 호출에 필요한 경험 원장, 공고 역량 분석, 이력서를 첨부하세요.',
    docTypes: ['experience_notes.md', 'job_analysis.md', 'resume.md'],
    optionalInStep: ['resume.md'],
  },
  4: {
    title: '4단계 · 모의면접 챗봇 문서 첨부',
    subtitle: '라운드제 모의면접(C) API가 질문 생성과 팩트 검증에 사용하는 핵심 4종 문서를 첨부하세요.',
    docTypes: ['cover_letter_draft.md', 'experience_notes.md', 'job_analysis.md', 'resume.md'],
    optionalInStep: [],
  },
};

interface ApiDocumentAttachModalProps {
  focusStep?: 1 | 2 | 3 | 4;
  onClose: () => void;
  onDocumentsUpdated: () => void;
}

export const ApiDocumentAttachModal: React.FC<ApiDocumentAttachModalProps> = ({
  focusStep,
  onClose,
  onDocumentsUpdated,
}) => {
  const [showAllDocs, setShowAllDocs] = useState(!focusStep);
  const [filesMap, setFilesMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [uploadingDoc, setUploadingDoc] = useState<string | null>(null);
  const [editingDoc, setEditingDoc] = useState<AttachableDocType | null>(null);
  const [editText, setEditText] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const bulkInputRef = useRef<HTMLInputElement | null>(null);

  const loadFiles = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listWorkspaceFiles();
      setFilesMap(res.files || {});
    } catch (err) {
      setError(err instanceof Error ? err.message : '문서 목록을 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFiles();
  }, [loadFiles]);

  const handleSingleUpload = async (docType: AttachableDocType, file: File) => {
    setError('');
    setNotice('');
    setUploadingDoc(docType);
    try {
      const res = await api.uploadWorkspaceFile(docType, file);
      setFilesMap((prev) => ({ ...prev, [docType]: res.content }));
      setNotice(
        `'${res.original_filename}' 파일을 ${docType}으로 첨부했습니다 (${res.chars.toLocaleString()}자). 실제 챗봇 API 호출 시 즉시 반영됩니다.`
      );
      if (editingDoc === docType) {
        setEditText(res.content);
      }
      onDocumentsUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : '파일 첨부에 실패했습니다.');
    } finally {
      setUploadingDoc(null);
    }
  };

  const handleBulkFiles = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;

    setError('');
    setNotice('');
    const matched: Array<{ docType: AttachableDocType; file: File }> = [];
    const unmatched: string[] = [];

    for (const f of arr) {
      const inferred = inferDocTypeFromFilename(f.name);
      if (inferred) {
        matched.push({ docType: inferred, file: f });
      } else {
        unmatched.push(f.name);
      }
    }

    if (matched.length === 0) {
      setError(
        `파일명에서 문서 유형을 자동 판별하지 못했습니다 (${unmatched.join(', ')}). 아래 각 항목의 [파일 첨부] 버튼으로 직접 선택해 주세요.`
      );
      return;
    }

    const uploadedNames: string[] = [];
    for (const item of matched) {
      setUploadingDoc(item.docType);
      try {
        const res = await api.uploadWorkspaceFile(item.docType, item.file);
        setFilesMap((prev) => ({ ...prev, [item.docType]: res.content }));
        uploadedNames.push(`${item.docType} ← ${item.file.name}`);
      } catch (err) {
        setError(
          `${item.file.name} 업로드 실패: ${err instanceof Error ? err.message : '오류'}`
        );
      }
    }
    setUploadingDoc(null);

    if (uploadedNames.length > 0) {
      onDocumentsUpdated();
      const extra =
        unmatched.length > 0
          ? ` (미매칭 파일: ${unmatched.join(', ')} — 아래 개별 버튼으로 첨부하세요)`
          : '';
      setNotice(`일괄 첨부 완료: ${uploadedNames.join(' · ')}${extra}`);
    }
  };

  const handleDownloadSample = async (docType: AttachableDocType) => {
    setError('');
    try {
      const res = await api.getSampleTemplate(docType);
      const blob = new Blob([res.content], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = docType;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : '샘플 양식 다운로드 실패');
    }
  };

  const handleOpenEdit = (docType: AttachableDocType) => {
    if (editingDoc === docType) {
      setEditingDoc(null);
      return;
    }
    setEditingDoc(docType);
    setEditText(filesMap[docType] || '');
  };

  const handleSaveEdit = async (docType: AttachableDocType) => {
    if (!editText.trim()) {
      setError('내용이 비어 있어 저장할 수 없습니다.');
      return;
    }
    setSavingEdit(true);
    setError('');
    setNotice('');
    try {
      const blob = new Blob([editText], { type: 'text/markdown;charset=utf-8' });
      const file = new File([blob], docType, { type: 'text/markdown' });
      const res = await api.uploadWorkspaceFile(docType, file);
      setFilesMap((prev) => ({ ...prev, [docType]: res.content }));
      setEditingDoc(null);
      setNotice(`${docType} 내용을 저장했습니다. 실제 챗봇 API 호출 시 즉시 반영됩니다.`);
      onDocumentsUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : '저장 실패');
    } finally {
      setSavingEdit(false);
    }
  };

  const stepCfg = focusStep && !showAllDocs ? STEP_FILTER_CONFIG[focusStep] : null;
  const visibleSlots = stepCfg
    ? stepCfg.docTypes
        .map((dt) => DOC_SLOTS.find((s) => s.docType === dt))
        .filter((s): s is DocSlotMeta => Boolean(s))
    : DOC_SLOTS;

  const isSlotOptional = (slot: DocSlotMeta): boolean => {
    if (stepCfg) {
      return Boolean(stepCfg.optionalInStep?.includes(slot.docType));
    }
    return Boolean(slot.optional);
  };

  const requiredSlots = visibleSlots.filter((s) => !isSlotOptional(s));
  const attachedRequiredCount = requiredSlots.filter((s) =>
    Boolean(filesMap[s.docType]?.trim())
  ).length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-3xl max-h-[90vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-emerald-800 to-teal-700 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-bold text-sm sm:text-base">
                  {stepCfg ? stepCfg.title : 'API 모드 문서 파일 첨부 (전체)'}
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-white/20 text-[11px] font-bold">
                  {stepCfg ? `${focusStep}단계 필수` : '핵심 문서'} {attachedRequiredCount}/
                  {requiredSlots.length} 준비됨
                </span>
              </div>
              <p className="text-[11px] text-emerald-100 mt-0.5">
                {stepCfg
                  ? stepCfg.subtitle
                  : '로컬 .md / .txt 문서를 첨부하면 실제 챗봇 API 호출 시 XML 컨텍스트로 즉시 주입됩니다.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
            title="닫기"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Bulk Drag & Drop Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files?.length) {
                handleBulkFiles(e.dataTransfer.files);
              }
            }}
            className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
              isDragging
                ? 'border-emerald-500 bg-emerald-50'
                : 'border-slate-300 bg-slate-50/70 hover:border-emerald-400'
            }`}
          >
            <input
              ref={bulkInputRef}
              type="file"
              accept=".md,.txt,.markdown"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  handleBulkFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-700">
                <FolderUp className="w-5 h-5 text-emerald-600 shrink-0" />
                <span>
                  <strong>여러 파일 한 번에 끌어다 놓기</strong> (파일명에{' '}
                  <code className="px-1 bg-white rounded border border-slate-200">resume</code>,{' '}
                  <code className="px-1 bg-white rounded border border-slate-200">experience</code>,{' '}
                  <code className="px-1 bg-white rounded border border-slate-200">job_analysis</code>,{' '}
                  <code className="px-1 bg-white rounded border border-slate-200">cover_letter</code>{' '}
                  포함 시 자동 매칭)
                </span>
              </div>
              <button
                type="button"
                onClick={() => bulkInputRef.current?.click()}
                className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-sm"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>일괄 선택</span>
              </button>
            </div>
          </div>

          {notice && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="py-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>현재 워크스페이스 문서 상태를 확인하는 중...</span>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleSlots.map((slot) => {
                const content = filesMap[slot.docType] || '';
                const hasContent = Boolean(content.trim());
                const isUploading = uploadingDoc === slot.docType;
                const isEditing = editingDoc === slot.docType;
                const optionalSlot = isSlotOptional(slot);

                return (
                  <div
                    key={slot.docType}
                    className={`rounded-xl border p-4 transition-colors ${
                      hasContent
                        ? 'bg-white border-emerald-200 shadow-sm'
                        : 'bg-slate-50/70 border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <FileText
                            className={`w-4 h-4 shrink-0 ${
                              hasContent ? 'text-emerald-600' : 'text-slate-400'
                            }`}
                          />
                          <span className="font-bold text-sm text-slate-900">{slot.title}</span>
                          <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-semibold">
                            {slot.docType}
                          </code>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              optionalSlot
                                ? 'bg-slate-100 text-slate-600'
                                : 'bg-blue-50 text-blue-700'
                            }`}
                          >
                            {stepCfg ? (optionalSlot ? '선택' : '필수') : slot.usedIn}
                          </span>
                          {hasContent ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                              첨부됨 · {content.length.toLocaleString()}자
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-600 text-[10px] font-bold">
                              {optionalSlot ? '선택 사항' : '미등록'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">{slot.description}</p>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                        <input
                          ref={(el) => {
                            fileInputRefs.current[slot.docType] = el;
                          }}
                          type="file"
                          accept=".md,.txt,.markdown"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleSingleUpload(slot.docType, f);
                            e.target.value = '';
                          }}
                        />

                        <button
                          type="button"
                          disabled={isUploading}
                          onClick={() => fileInputRefs.current[slot.docType]?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold shadow-sm"
                        >
                          {isUploading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          <span>{hasContent ? '파일 교체' : '파일 첨부'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenEdit(slot.docType)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>{isEditing ? '접기' : '직접 편집'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDownloadSample(slot.docType)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
                          title="샘플 Markdown 양식 다운로드"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>양식</span>
                        </button>
                      </div>
                    </div>

                    {isEditing && (
                      <div className="mt-3 pt-3 border-t border-slate-200 space-y-2">
                        <textarea
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          rows={8}
                          placeholder={`${slot.docType} 내용을 직접 입력하거나 붙여넣으세요...`}
                          className="w-full p-3 rounded-lg border border-slate-300 font-mono text-xs text-slate-800 leading-relaxed outline-none focus:border-emerald-500"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingDoc(null)}
                            className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
                          >
                            취소
                          </button>
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={() => handleSaveEdit(slot.docType)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>{savingEdit ? '저장 중...' : '저장 및 반영'}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-center gap-3 flex-wrap">
            <span>
              ※ 기존 파일이 있으면 <code className="px-1 bg-slate-200/70 rounded">archive/</code>에 자동 백업됩니다.
            </span>
            {focusStep && (
              <button
                type="button"
                onClick={() => setShowAllDocs((v) => !v)}
                className="text-emerald-700 hover:underline font-semibold"
              >
                {showAllDocs
                  ? `${focusStep}단계 필요 문서만 보기`
                  : '전체 5종 문서 모두 보기'}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-bold"
          >
            완료
          </button>
        </div>
      </div>
    </div>
  );
};
