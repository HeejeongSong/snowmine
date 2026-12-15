import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Database,
  FileText,
  Send,
  Sparkles,
  Upload,
  User,
} from 'lucide-react';
import { api, streamChat } from '../api/client';
import type { ChatMessage, StudentProfile } from '../types';
import { MarkdownMessage } from './MarkdownMessage';

interface SchoolSyncPanelProps {
  botMode: 'Mock' | 'API';
  ensureConsent: () => Promise<boolean>;
  onGoNext: () => void;
  onDocumentsChanged: () => void;
  onOpenDocAttach?: () => void;
}

export const SchoolSyncPanel: React.FC<SchoolSyncPanelProps> = ({
  botMode,
  ensureConsent,
  onGoNext,
  onDocumentsChanged,
  onOpenDocAttach,
}) => {
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [includeBasic, setIncludeBasic] = useState(true);
  const [selectedSch, setSelectedSch] = useState<string[]>([]);
  const [selectedAwd, setSelectedAwd] = useState<string[]>([]);
  const [selectedExt, setSelectedExt] = useState<string[]>([]);
  const [selectedVol, setSelectedVol] = useState<string[]>([]);

  const [resumeMd, setResumeMd] = useState('');
  const [expMd, setExpMd] = useState('');
  const [activeDocTab, setActiveDocTab] = useState<'resume' | 'experience'>('resume');
  const [building, setBuilding] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  // Experience Discovery Chatbot state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [chatError, setChatError] = useState('');
  const [pendingExpDoc, setPendingExpDoc] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    const init = async () => {
      try {
        const [{ profile: p }, filesRes, histRes] = await Promise.all([
          api.getSchoolProfile(),
          api.listWorkspaceFiles(),
          api.getChatHistory('experience'),
        ]);
        setProfile(p);
        setSelectedSch(p.scholarships.filter((s) => s.checked_default).map((s) => s.id));
        setSelectedAwd(p.awards_and_penalties.filter((a) => a.checked_default).map((a) => a.id));
        setSelectedExt(p.extracurricular.filter((e) => e.checked_default).map((e) => e.id));
        setSelectedVol((p.volunteer || []).filter((v) => v.checked_default).map((v) => v.id));
        if (filesRes.files['resume.md']) setResumeMd(filesRes.files['resume.md']);
        if (filesRes.files['experience_notes.md']) setExpMd(filesRes.files['experience_notes.md']);
        setMessages(histRes.messages || []);
      } catch (err) {
        setStatusMsg(err instanceof Error ? err.message : '학사 정보를 불러오지 못했습니다.');
      }
    };
    init();
  }, []);

  useEffect(() => {
    if (messages.length > 0 && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, streaming]);

  const toggleItem = (list: string[], id: string, setter: (v: string[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const handleBuildResume = async () => {
    setBuilding(true);
    setStatusMsg('');
    try {
      const res = await api.buildResume({
        include_basic_info: includeBasic,
        scholarship_ids: selectedSch,
        award_ids: selectedAwd,
        extracurricular_ids: selectedExt,
        volunteer_ids: selectedVol,
      });
      setResumeMd(res.content);
      setActiveDocTab('resume');
      setStatusMsg(
        res.archived_previous
          ? `resume.md가 갱신되었습니다. (기존 파일 백업: archive/${res.archived_previous})`
          : 'resume.md가 생성되었습니다. 이제 아래 경험 발굴 챗봇과 대화해 경험 원장을 만들어 보세요.'
      );
      onDocumentsChanged();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : '이력서 생성 실패');
    } finally {
      setBuilding(false);
    }
  };

  const sendExperienceMessage = async (text: string, action?: string) => {
    if (!resumeMd) {
      setChatError('먼저 위에서 [이력서(resume.md) 생성]을 완료해 주세요.');
      return;
    }
    if (!text.trim() && !action) return;
    const allowed = await ensureConsent();
    if (!allowed) {
      setChatError('전송 동의가 완료되지 않아 챗봇을 호출하지 않았습니다.');
      return;
    }
    setChatError('');
    setStreaming(true);

    const userMsg = text.trim() || (action === 'finish_experience' ? '종료' : '경험 발굴을 시작해 주세요.');
    setMessages((prev) => [...prev, { role: 'user', content: userMsg }, { role: 'assistant', content: '' }]);
    setInput('');

    await streamChat(
      { bot_type: 'experience', message: userMsg, action },
      {
        onDelta: (chunk) => {
          setMessages((prev) => {
            const copy = [...prev];
            const last = copy[copy.length - 1];
            if (last && last.role === 'assistant') {
              copy[copy.length - 1] = { ...last, content: last.content + chunk };
            }
            return copy;
          });
        },
        onDone: (payload) => {
          setStreaming(false);
          if (payload.pending_approval?.filename === 'experience_notes.md') {
            setPendingExpDoc(payload.pending_approval.content);
          }
        },
        onError: (msg) => {
          setStreaming(false);
          setChatError(msg);
          setMessages((prev) => prev.slice(0, -1));
        },
      }
    );
  };

  const handleApproveExperience = async () => {
    if (!pendingExpDoc) return;
    setApproving(true);
    try {
      const res = await api.approveDoc('experience_notes.md', pendingExpDoc);
      setExpMd(res.content);
      setPendingExpDoc(null);
      setActiveDocTab('experience');
      setStatusMsg(
        res.archived_previous
          ? `experience_notes.md 승인 저장 완료 (기존 파일 백업: archive/${res.archived_previous})`
          : 'experience_notes.md가 승인 저장되었습니다.'
      );
      onDocumentsChanged();
    } catch (err) {
      setChatError(err instanceof Error ? err.message : '승인 저장 실패');
    } finally {
      setApproving(false);
    }
  };

  if (!profile) {
    return <div className="p-8 text-center text-slate-500 text-sm">학사 정보를 불러오는 중...</div>;
  }

  return (
    <div className="max-w-7xl mx-auto p-4 grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left Column: Academic Sync + Experience Discovery Chatbot */}
      <div className="lg:col-span-6 space-y-5">
        {/* Card 1: School Academic Sync */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
            <div className="flex items-center gap-2">
              <Database className="w-5 h-5 text-blue-700" />
              <h2 className="font-bold text-slate-900 text-base">
                학교 학사·비교과 정보 연동
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">
                샘플 데이터
              </span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-100 text-sky-800">
                향후 연동
              </span>
            </div>
          </div>

          <div className="p-5 space-y-4 text-sm">
            {/* Basic info */}
            <label className="flex items-start gap-3 p-3 rounded-xl bg-blue-50/60 border border-blue-100 cursor-pointer">
              <input
                type="checkbox"
                checked={includeBasic}
                onChange={(e) => setIncludeBasic(e.target.checked)}
                className="mt-1 rounded text-blue-700"
              />
              <div className="flex-1">
                <div className="font-semibold text-slate-900">
                  기본·학적 정보 ({profile.basic_info.name} · {profile.student_id})
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  {profile.basic_info.department} / {profile.basic_info.double_major} ·{' '}
                  {profile.basic_info.grade}학년 {profile.basic_info.semester}학기 (졸업예정:{' '}
                  {profile.basic_info.expected_graduation})
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  ※ 개인정보 최소화 원칙에 따라 성적(평점)은 연동하지 않으며, 전화번호·이메일은 챗봇 API 전송 시 자동 마스킹됩니다.
                </p>
              </div>
            </label>

            {/* Scholarships */}
            <div>
              <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                장학 이력
              </h3>
              <div className="space-y-1.5">
                {profile.scholarships.map((s) => (
                  <label
                    key={s.id}
                    className="flex items-center gap-2.5 p-2 rounded-lg hover:bg-slate-50 border border-slate-100 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedSch.includes(s.id)}
                      onChange={() => toggleItem(selectedSch, s.id, setSelectedSch)}
                      className="rounded text-blue-700"
                    />
                    <span className="text-xs font-medium text-slate-800">
                      [{s.semester}] {s.name}
                    </span>
                    <span className="text-[11px] text-slate-500 ml-auto">{s.organization}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Awards */}
            <div>
              <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                수상 · 상벌
              </h3>
              <div className="space-y-1.5">
                {profile.awards_and_penalties
                  .filter((a) => a.type === '수상')
                  .map((a) => (
                    <label
                      key={a.id}
                      className="flex items-start gap-2.5 p-2 rounded-lg hover:bg-slate-50 border border-slate-100 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedAwd.includes(a.id)}
                        onChange={() => toggleItem(selectedAwd, a.id, setSelectedAwd)}
                        className="mt-0.5 rounded text-blue-700"
                      />
                      <div className="text-xs">
                        <div className="font-medium text-slate-800">
                          [{a.date}] {a.title} ({a.team_size}인 팀)
                        </div>
                        {a.note && <div className="text-slate-500 text-[11px]">{a.note}</div>}
                      </div>
                    </label>
                  ))}
              </div>
            </div>

            {/* Extracurricular */}
            <div>
              <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                비교과 수료사항
              </h3>
              <div className="space-y-1.5">
                {profile.extracurricular.map((e) => (
                  <label
                    key={e.id}
                    className="flex items-start gap-2.5 p-2 rounded-lg hover:bg-slate-50 border border-slate-100 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedExt.includes(e.id)}
                      onChange={() => toggleItem(selectedExt, e.id, setSelectedExt)}
                      className="mt-0.5 rounded text-blue-700"
                    />
                    <div className="text-xs flex-1">
                      <div className="font-medium text-slate-800">{e.title}</div>
                      <div className="text-[11px] text-slate-500">
                        {e.period} · {e.organization} · {e.hours}시간 · {e.status}
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* Volunteer */}
            <div>
              <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                봉사 활동
              </h3>
              <div className="space-y-1.5">
                {(profile.volunteer || []).map((v) => (
                  <label
                    key={v.id}
                    className="flex items-start gap-2.5 p-2 rounded-lg hover:bg-slate-50 border border-slate-100 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedVol.includes(v.id)}
                      onChange={() => toggleItem(selectedVol, v.id, setSelectedVol)}
                      className="mt-0.5 rounded text-blue-700"
                    />
                    <div className="text-xs flex-1">
                      <div className="font-medium text-slate-800">{v.title}</div>
                      <div className="text-[11px] text-slate-500">
                        {v.period} · {v.organization} · {v.hours}시간 · {v.status}
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleBuildResume}
              disabled={building}
              className="w-full py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              <span>{building ? '생성 중...' : '선택 항목으로 이력서(resume.md) 자동 생성'}</span>
            </button>

            {statusMsg && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{statusMsg}</span>
              </div>
            )}
          </div>
        </section>

        {/* Card 2: Experience Discovery Chatbot (A) */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
            <div className="flex items-center gap-2">
              <Bot className="w-5 h-5 text-indigo-600" />
              <div>
                <h2 className="font-bold text-slate-900 text-sm">
                  경험 발굴 챗봇 (A · 인터뷰어)
                </h2>
                <p className="text-[11px] text-slate-500">
                  이력서 생성 후 사실 단위로 질문해 경험 원장(experience_notes.md)을 정리합니다.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {botMode === 'API' && onOpenDocAttach && (
                <button
                  type="button"
                  onClick={onOpenDocAttach}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-sm"
                  title="로컬 .md/.txt 파일로 이력서·경험 원장 직접 첨부"
                >
                  <Upload className="w-3 h-3" />
                  <span>이력서 첨부</span>
                </button>
              )}
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                  botMode === 'API'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-sky-50 text-sky-700 border-sky-200'
                }`}
              >
                {botMode}
              </span>
            </div>
          </div>

          <div ref={chatScrollRef} className="p-4 h-72 overflow-y-auto space-y-3 bg-slate-50/40">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-4">
                <p className="text-xs text-slate-500 mb-3">
                  {resumeMd
                    ? '이력서가 준비되었습니다. 아래 버튼으로 경험 발굴 인터뷰를 시작할 수 있습니다.'
                    : '위에서 먼저 이력서(resume.md)를 생성하면 경험 발굴 챗봇과 대화할 수 있습니다.'}
                </p>
                <button
                  type="button"
                  disabled={!resumeMd || streaming}
                  onClick={() => sendExperienceMessage('이력서를 바탕으로 경험 발굴 인터뷰를 시작해 주세요.')}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-semibold"
                >
                  경험 발굴 인터뷰 시작하기
                </button>
              </div>
            ) : (
              messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex gap-2.5 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {m.role === 'assistant' && (
                    <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0 mt-0.5">
                      <Bot className="w-4 h-4" />
                    </div>
                  )}
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-blue-700 text-white whitespace-pre-wrap'
                        : 'bg-white border border-slate-200 text-slate-800 shadow-sm'
                    }`}
                  >
                    {m.role === 'assistant' ? (
                      m.content ? (
                        <MarkdownMessage content={m.content} />
                      ) : streaming ? (
                        '...'
                      ) : (
                        ''
                      )
                    ) : (
                      m.content
                    )}
                  </div>
                  {m.role === 'user' && (
                    <div className="w-7 h-7 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                      <User className="w-4 h-4" />
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {chatError && (
            <div className="mx-4 my-2 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{chatError}</span>
            </div>
          )}

          {pendingExpDoc && (
            <div className="mx-4 my-2 p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs space-y-2">
              <div className="font-bold text-amber-900">
                경험 원장(`experience_notes.md`) 초안이 생성되었습니다.
              </div>
              <p className="text-amber-800">
                학생 승인 후에만 파일로 저장되며, 기존 파일이 있으면 `archive/` 폴더에 자동 백업됩니다.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={approving}
                  onClick={handleApproveExperience}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                >
                  {approving ? '저장 중...' : '승인 및 experience_notes.md 저장'}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingExpDoc(null)}
                  className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-medium"
                >
                  보류
                </button>
              </div>
            </div>
          )}

          <div className="p-3 border-t border-slate-100 bg-white flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendExperienceMessage(input);
                }
              }}
              disabled={!resumeMd || streaming}
              placeholder={
                resumeMd
                  ? '경험에 대한 사실을 입력해 주세요...'
                  : '이력서 생성 후 입력 가능합니다'
              }
              className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 focus:ring-2 focus:ring-indigo-500 outline-none disabled:bg-slate-100"
            />
            <button
              type="button"
              disabled={!resumeMd || streaming || !input.trim()}
              onClick={() => sendExperienceMessage(input)}
              className="p-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white"
              title="전송"
            >
              <Send className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!resumeMd || streaming}
              onClick={() => sendExperienceMessage('종료', 'finish_experience')}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap"
            >
              종료 및 원장 추출
            </button>
          </div>
        </section>
      </div>

      {/* Right Column: Live Markdown Viewer for resume.md & experience_notes.md */}
      <div className="lg:col-span-6 flex flex-col">
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm flex-1 flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveDocTab('resume')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                  activeDocTab === 'resume'
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>resume.md</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveDocTab('experience')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                  activeDocTab === 'experience'
                    ? 'bg-indigo-700 text-white'
                    : 'text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>experience_notes.md</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onGoNext}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-semibold"
            >
              <span>2단계 SNOWISE 공고·역량으로 이동</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-5 flex-1 overflow-y-auto bg-slate-950 text-slate-100 font-mono text-xs leading-relaxed whitespace-pre-wrap">
            {activeDocTab === 'resume'
              ? resumeMd || '// 좌측에서 학사 항목을 선택하고 [이력서(resume.md) 자동 생성] 버튼을 눌러 주세요.'
              : expMd ||
                '// 경험 발굴 챗봇과 대화 후 [종료 및 원장 추출] → 승인 저장을 완료하면 여기에 experience_notes.md가 표시됩니다.'}
          </div>
        </section>
      </div>
    </div>
  );
};
