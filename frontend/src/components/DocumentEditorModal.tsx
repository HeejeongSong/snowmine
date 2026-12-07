import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Columns2,
  Edit3,
  FileText,
  Save,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import type { DiffRow } from '../types';

interface DocumentEditorModalProps {
  filename: string;
  hintPoint?: string;
  onClose: () => void;
  onSaved: () => void;
}

/** Highlight changed tokens between a before/after line pair for clear inline diff. */
function highlightInlineDiff(before: string, after: string): {
  beforeNode: React.ReactNode;
  afterNode: React.ReactNode;
} {
  if (before === after) {
    return { beforeNode: before, afterNode: after };
  }
  const bTokens = before.split(/(\s+)/);
  const aTokens = after.split(/(\s+)/);

  let prefix = 0;
  while (
    prefix < bTokens.length &&
    prefix < aTokens.length &&
    bTokens[prefix] === aTokens[prefix]
  ) {
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < bTokens.length - prefix &&
    suffix < aTokens.length - prefix &&
    bTokens[bTokens.length - 1 - suffix] === aTokens[aTokens.length - 1 - suffix]
  ) {
    suffix++;
  }

  const bPre = bTokens.slice(0, prefix).join('');
  const bMid = bTokens.slice(prefix, bTokens.length - suffix).join('');
  const bSuf = suffix > 0 ? bTokens.slice(bTokens.length - suffix).join('') : '';

  const aPre = aTokens.slice(0, prefix).join('');
  const aMid = aTokens.slice(prefix, aTokens.length - suffix).join('');
  const aSuf = suffix > 0 ? aTokens.slice(aTokens.length - suffix).join('') : '';

  return {
    beforeNode: (
      <>
        {bPre}
        {bMid && (
          <mark className="bg-rose-200 text-rose-950 line-through px-0.5 rounded">
            {bMid}
          </mark>
        )}
        {bSuf}
      </>
    ),
    afterNode: (
      <>
        {aPre}
        {aMid && (
          <mark className="bg-emerald-200 text-emerald-950 font-semibold px-0.5 rounded">
            {aMid}
          </mark>
        )}
        {aSuf}
      </>
    ),
  };
}

export const DocumentEditorModal: React.FC<DocumentEditorModalProps> = ({
  filename,
  hintPoint,
  onClose,
  onSaved,
}) => {
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [viewMode, setViewMode] = useState<'edit' | 'diff' | 'example'>('edit');
  const [diffRows, setDiffRows] = useState<DiffRow[]>([]);
  const [archiveName, setArchiveName] = useState<string | null>(null);

  // Reference before/after example for cover_letter_draft.md (Requirement 9)
  const [exampleDiff, setExampleDiff] = useState<{
    note: string;
    diff: DiffRow[];
  } | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await api.getWorkspaceFile(filename);
        setContent(res.content || '');
        if (res.latest_archive) {
          const diffRes = await api.getFileDiff(filename);
          setDiffRows(diffRes.diff || []);
          setArchiveName(diffRes.archive_filename);
        }
        if (filename.includes('cover_letter')) {
          const ex = await api.getRevisedExample();
          setExampleDiff({ note: ex.note, diff: ex.diff });
        }
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [filename]);

  const handleSave = async () => {
    setSaving(true);
    setSavedNotice('');
    try {
      const res = await api.saveWorkspaceFile(filename, content, true);
      setDiffRows(res.diff || []);
      setArchiveName(res.archived_previous);
      setSavedNotice(
        res.archived_previous
          ? `저장 완료! 기존 문서는 archive/${res.archived_previous}에 백업되었으며 아래에서 수정 전·후 비교를 확인할 수 있습니다.`
          : '저장 완료! (수정된 변경 사항이 없어 백업을 생략했습니다.)'
      );
      if (res.diff && res.diff.length > 0) {
        setViewMode('diff');
      }
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  const renderSideBySideDiff = (rows: DiffRow[], leftLabel: string, rightLabel: string) => (
    <div className="rounded-xl border border-slate-200 overflow-hidden text-xs">
      <div className="grid grid-cols-2 bg-slate-100 border-b border-slate-200 font-bold text-slate-700">
        <div className="px-3.5 py-2 border-r border-slate-200">{leftLabel}</div>
        <div className="px-3.5 py-2">{rightLabel}</div>
      </div>
      <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
        {rows.map((row, idx) => {
          const isChanged = row.type !== 'equal';
          const { beforeNode, afterNode } =
            row.type === 'replace'
              ? highlightInlineDiff(row.before, row.after)
              : { beforeNode: row.before, afterNode: row.after };
          return (
            <div key={idx} className="grid grid-cols-2 font-mono text-[11px] leading-relaxed">
              <div
                className={`px-3 py-1.5 border-r border-slate-200 whitespace-pre-wrap break-words ${
                  row.type === 'delete' || row.type === 'replace'
                    ? 'bg-rose-50/80 text-rose-950'
                    : 'bg-white text-slate-600'
                }`}
              >
                <span className="inline-block w-6 text-slate-400 select-none">
                  {row.before_no ?? ''}
                </span>
                {beforeNode}
              </div>
              <div
                className={`px-3 py-1.5 whitespace-pre-wrap break-words ${
                  row.type === 'insert' || row.type === 'replace'
                    ? 'bg-emerald-50/80 text-emerald-950'
                    : isChanged
                    ? 'bg-slate-50 text-slate-400'
                    : 'bg-white text-slate-700'
                }`}
              >
                <span className="inline-block w-6 text-slate-400 select-none">
                  {row.after_no ?? ''}
                </span>
                {afterNode}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-blue-700" />
            <h3 className="font-bold text-slate-900 text-sm">
              학생 직접 문서 수정 — <span className="font-mono text-blue-700">{filename}</span>
            </h3>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setViewMode('edit')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold ${
                viewMode === 'edit'
                  ? 'bg-blue-700 text-white'
                  : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>직접 수정</span>
            </button>
            <button
              type="button"
              disabled={diffRows.length === 0}
              onClick={() => setViewMode('diff')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold disabled:opacity-40 ${
                viewMode === 'diff'
                  ? 'bg-emerald-700 text-white'
                  : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span>수정 전·후 비교</span>
            </button>
            {exampleDiff && (
              <button
                type="button"
                onClick={() => setViewMode('example')}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold ${
                  viewMode === 'example'
                    ? 'bg-amber-600 text-white'
                    : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>인과 제거 수정 예시</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500 ml-1"
              aria-label="닫기"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {hintPoint && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
              <strong className="block mb-1">
                면접 피드백 수정 포인트 (AI가 대신 고치지 않고 학생이 직접 수정합니다):
              </strong>
              <p className="leading-relaxed">{hintPoint}</p>
            </div>
          )}

          {savedNotice && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedNotice}</span>
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-xs text-slate-500">문서를 불러오는 중...</div>
          ) : viewMode === 'edit' ? (
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={15}
              className="w-full p-4 rounded-xl border border-slate-300 font-mono text-xs leading-relaxed outline-none focus:ring-2 focus:ring-blue-500"
            />
          ) : viewMode === 'diff' ? (
            <div className="space-y-2">
              <div className="text-xs text-slate-600 flex items-center justify-between">
                <span>
                  저장된 변경 내역을 나란히 비교합니다. (삭제된 구문은 빨강, 추가·수정된 구문은 초록 강조)
                </span>
                {archiveName && (
                  <span className="font-mono text-[11px] text-slate-500">
                    백업: archive/{archiveName}
                  </span>
                )}
              </div>
              {renderSideBySideDiff(diffRows, '수정 전 (archive 백업본)', '수정 후 (현재 저장본)')}
            </div>
          ) : exampleDiff ? (
            <div className="space-y-2">
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900">
                <strong>참고 예시 (데모용 가상 데이터):</strong> {exampleDiff.note}
                <span className="block mt-1 text-[11px] text-blue-700">
                  ※ AI가 자동으로 문서를 덮어쓰지 않습니다. 예시를 참고해 [직접 수정] 탭에서 본인
                  문장을 직접 수정한 뒤 저장해 보세요.
                </span>
              </div>
              {renderSideBySideDiff(
                exampleDiff.diff,
                '수정 전 예시 (인과 미확인 포함)',
                '수정 후 예시 (인과 제거 · 사실만 나열)'
              )}
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500">
            저장하면 기존 파일이 `archive/`에 백업되고 수정 전·후 비교 화면으로 자동 전환됩니다.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-100"
            >
              닫기
            </button>
            {viewMode === 'edit' && (
              <button
                type="button"
                disabled={saving || loading}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? '저장 중...' : '저장 후 수정 전·후 비교'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
