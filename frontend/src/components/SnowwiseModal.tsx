import React, { useMemo, useState } from 'react';
import { RotateCcw, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import type { JobPosting } from '../types';

interface SnowwiseModalProps {
  jobs: JobPosting[];
  selectedJobId: string | null;
  onSelect: (job: JobPosting) => void;
  onClose: () => void;
}

interface BoardRow {
  no: string;
  region: string;
  companyType: string;
  employmentCategory: string;
  company: string;
  title: string;
  period: string;
  views: number;
  registeredAt: string;
  linkedJob?: JobPosting;
  isRecommended?: boolean;
}

const EMPLOYMENT_OPTIONS = ['정규직', '인턴', '채용연계인턴', '계약직'];
const COMPANY_TYPE_OPTIONS = [
  '대기업',
  '중견기업',
  '공공기관',
  '소기업',
  '강소기업',
  '외국계기업',
  '일반기업',
  '기타',
];

export const SnowwiseModal: React.FC<SnowwiseModalProps> = ({
  jobs,
  selectedJobId,
  onSelect,
  onClose,
}) => {
  const [statusFilter, setStatusFilter] = useState('전체');
  const [dateType, setDateType] = useState('등록일');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedEmpTypes, setSelectedEmpTypes] = useState<string[]>([]);
  const [selectedCompTypes, setSelectedCompTypes] = useState<string[]>([]);
  const [keyword, setKeyword] = useState('');
  const [appliedKeyword, setAppliedKeyword] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const rows: BoardRow[] = useMemo(() => {
    const job002 = jobs.find((j) => j.job_id === '1081');
    const job001 = jobs.find((j) => j.job_id === '1080');
    const job003 = jobs.find((j) => j.job_id === '1079');

    const demoRows: BoardRow[] = [
      ...(job002
        ? [
            {
              no: job002.job_id,
              region: '서울',
              companyType: '강소기업',
              employmentCategory: '정규직',
              company: job002.company,
              title: `[클라우드브릿지] ${job002.position} 채용 (포스터 공고)`,
              period: '2026.12.05~2026.12.20',
              views: 24,
              registeredAt: '2026.12.05',
              linkedJob: job002,
              isRecommended: true,
            },
          ]
        : []),
      ...(job001
        ? [
            {
              no: job001.job_id,
              region: '서울',
              companyType: '일반기업',
              employmentCategory: '채용연계인턴',
              company: job001.company,
              title: `[테크스노우] ${job001.position} 모집`,
              period: '2026.12.04~2026.12.15',
              views: 19,
              registeredAt: '2026.12.04',
              linkedJob: job001,
              isRecommended: true,
            },
          ]
        : []),
      ...(job003
        ? [
            {
              no: job003.job_id,
              region: '서울',
              companyType: '일반기업',
              employmentCategory: '인턴',
              company: job003.company,
              title: `[넥스트에듀AI] ${job003.position} 채용`,
              period: '2026.12.04~2026.12.28',
              views: 14,
              registeredAt: '2026.12.04',
              linkedJob: job003,
              isRecommended: true,
            },
          ]
        : []),
      // Reference board rows matching SNOWISE portal layout (sample display rows)
      {
        no: '1078',
        region: '대전',
        companyType: '대기업',
        employmentCategory: '정규직',
        company: '쎄트렉아이',
        title: '[쎄트렉아이] 2026년 12월 신입 채용, SI Future-Ship 모집 (12/7~12/20)',
        period: '2026.12.07~2026.12.20',
        views: 8,
        registeredAt: '2026.12.04',
      },
      {
        no: '1077',
        region: '서울',
        companyType: '대기업',
        employmentCategory: '정규직',
        company: 'KT 나스미디어',
        title: '[KT 나스미디어] 경영기획팀 신입사원 채용',
        period: '2026.12.04~2026.12.31',
        views: 17,
        registeredAt: '2026.12.04',
      },
      {
        no: '1076',
        region: '서울',
        companyType: '기타',
        employmentCategory: '정규직',
        company: '(주)스캐터랩',
        title: '[스캐터랩(제타)] 회계총무 담당자',
        period: '2026.12.04~2027.01.04',
        views: 2,
        registeredAt: '2026.12.04',
      },
      {
        no: '1075',
        region: '서울',
        companyType: '중견기업',
        employmentCategory: '인턴',
        company: '삼일회계법인',
        title: '[삼일회계법인] General Affair(총무) Busy Season 메일룸 인턴 채용',
        period: '2026.12.04~2026.12.09',
        views: 9,
        registeredAt: '2026.12.04',
      },
      {
        no: '1074',
        region: '서울 외',
        companyType: '기타',
        employmentCategory: '정규직',
        company: '(재)카트리시험연구원',
        title: '[KATRI시험연구원] 2027년 신입직원 채용공고',
        period: '2026.12.04~2026.12.14',
        views: 6,
        registeredAt: '2026.12.04',
      },
      {
        no: '1073',
        region: '서울',
        companyType: '일반기업',
        employmentCategory: '정규직',
        company: '(주)비바리퍼블리카',
        title: '[토스 채용] Sales Specialist (광고) 채용 안내',
        period: '2026.12.04~2027.01.04',
        views: 5,
        registeredAt: '2026.12.04',
      },
      {
        no: '1072',
        region: '서울',
        companyType: '중견기업',
        employmentCategory: '인턴',
        company: '(주)맨파워코리아',
        title: '[맨파워코리아] 본사 인턴사원 채용',
        period: '2026.12.03~2026.12.18',
        views: 13,
        registeredAt: '2026.12.03',
      },
    ];
    return demoRows;
  }, [jobs]);

  const filteredRows = useMemo(() => {
    return rows.filter((row) => {
      if (
        selectedEmpTypes.length > 0 &&
        !selectedEmpTypes.includes(row.employmentCategory)
      ) {
        return false;
      }
      if (
        selectedCompTypes.length > 0 &&
        !selectedCompTypes.includes(row.companyType)
      ) {
        return false;
      }
      if (appliedKeyword.trim()) {
        const q = appliedKeyword.trim().toLowerCase();
        if (
          !row.company.toLowerCase().includes(q) &&
          !row.title.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [rows, selectedEmpTypes, selectedCompTypes, appliedKeyword]);

  const toggleArr = (list: string[], val: string, setter: (v: string[]) => void) => {
    setter(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);
  };

  const handleResetFilters = () => {
    setStatusFilter('전체');
    setDateType('등록일');
    setStartDate('');
    setEndDate('');
    setSelectedEmpTypes([]);
    setSelectedCompTypes([]);
    setKeyword('');
    setAppliedKeyword('');
  };

  const handleRowClick = (row: BoardRow) => {
    if (row.linkedJob) {
      onSelect(row.linkedJob);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Popup Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3 className="font-bold text-base">SNOWISE 채용공고 목록</h3>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-400/20 border border-amber-400/40 text-amber-300">
              데모용 가상 데이터
            </span>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-400/20 border border-sky-400/40 text-sky-200">
              SNOWISE 포털 향후 연동
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white"
            aria-label="팝업 닫기"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search & Filter Box (matching reference SNOWWISE layout) */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 space-y-3 text-xs">
          {/* Row 1: 진행상태 / 기간 / 채용구분 */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-700">진행상태</span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700"
              >
                <option value="전체">전체</option>
                <option value="진행중">진행중</option>
                <option value="마감임박">마감임박</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-700">기간</span>
              <select
                value={dateType}
                onChange={(e) => setDateType(e.target.value)}
                className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700"
              >
                <option value="등록일">등록일</option>
                <option value="마감일">마감일</option>
              </select>
              <input
                type="text"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                placeholder="yyyy.mm.dd"
                className="w-24 px-2 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700"
              />
              <span className="text-slate-400">~</span>
              <input
                type="text"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                placeholder="yyyy.mm.dd"
                className="w-24 px-2 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-slate-700">채용구분</span>
              {EMPLOYMENT_OPTIONS.map((opt) => (
                <label
                  key={opt}
                  className="inline-flex items-center gap-1 text-slate-700 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedEmpTypes.includes(opt)}
                    onChange={() => toggleArr(selectedEmpTypes, opt, setSelectedEmpTypes)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  <span>{opt}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Row 2: 기업구분 / 검색 */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-slate-700">기업구분</span>
              {COMPANY_TYPE_OPTIONS.map((opt) => (
                <label
                  key={opt}
                  className="inline-flex items-center gap-1 text-slate-700 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedCompTypes.includes(opt)}
                    onChange={() => toggleArr(selectedCompTypes, opt, setSelectedCompTypes)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  <span>{opt}</span>
                </label>
              ))}
            </div>

            <div className="flex items-center gap-1.5 ml-auto">
              <span className="font-bold text-slate-700">검색</span>
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') setAppliedKeyword(keyword);
                }}
                placeholder="회사명 또는 채용명으로 검색"
                className="w-52 px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-800 outline-none focus:border-blue-600"
              />
              <button
                type="button"
                onClick={handleResetFilters}
                className="p-1.5 rounded-full border border-slate-300 bg-white hover:bg-slate-100 text-slate-600"
                title="필터 초기화"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setAppliedKeyword(keyword)}
                className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full bg-[#0b56a8] hover:bg-[#094587] text-white font-semibold"
              >
                <Search className="w-3.5 h-3.5" />
                <span>검색</span>
              </button>
            </div>
          </div>
        </div>

        {/* Info Banner */}
        <div className="px-6 py-2 bg-blue-50/80 border-b border-blue-100 text-xs text-blue-900 flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-blue-700 shrink-0" />
            <strong>시연용 상세 연동 공고(상단 3건)</strong>를 클릭하면 공고 내용이 선택되고 팝업이 닫힙니다.
          </span>
          <span className="text-[11px] text-blue-700 hidden sm:inline flex items-center gap-1">
            <SlidersHorizontal className="w-3 h-3 inline mr-1" />
            클라우드브릿지(1081번)는 포스터 공고 시연용
          </span>
        </div>

        {/* Board Table */}
        <div className="flex-1 overflow-y-auto px-6 py-3">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-t-2 border-slate-800 border-b border-slate-300 bg-slate-50 text-slate-700">
                <th className="py-2.5 px-2 text-center w-16 font-bold">번호</th>
                <th className="py-2.5 px-2 text-center w-16 font-bold">지역</th>
                <th className="py-2.5 px-2 text-center w-20 font-bold">기업분류</th>
                <th className="py-2.5 px-3 text-center w-36 font-bold">회사명</th>
                <th className="py-2.5 px-3 text-left font-bold">채용명</th>
                <th className="py-2.5 px-2 text-center w-36 font-bold">모집기간</th>
                <th className="py-2.5 px-2 text-center w-16 font-bold">조회수</th>
                <th className="py-2.5 px-2 text-center w-24 font-bold">등록일시</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredRows.map((row) => {
                const isSelected =
                  row.linkedJob && row.linkedJob.job_id === selectedJobId;
                const clickable = Boolean(row.linkedJob);
                return (
                  <tr
                    key={row.no}
                    onClick={() => handleRowClick(row)}
                    className={`transition-colors ${
                      clickable
                        ? isSelected
                          ? 'bg-blue-100/70 cursor-pointer font-semibold'
                          : 'bg-blue-50/25 hover:bg-blue-50 cursor-pointer'
                        : 'text-slate-500 hover:bg-slate-50/70 cursor-default'
                    }`}
                  >
                    <td className="py-3 px-2 text-center font-mono text-slate-600">{row.no}</td>
                    <td className="py-3 px-2 text-center text-slate-700">{row.region}</td>
                    <td className="py-3 px-2 text-center text-slate-700">{row.companyType}</td>
                    <td className="py-3 px-3 text-center font-medium text-slate-800">
                      {row.company}
                    </td>
                    <td className="py-3 px-3 text-left">
                      <div className="flex items-center gap-2 flex-wrap">
                        {row.isRecommended && (
                          <span className="px-1.5 py-0.5 rounded bg-[#0b56a8] text-white text-[10px] font-bold shrink-0">
                            선택 가능
                          </span>
                        )}
                        <span
                          className={
                            clickable
                              ? 'text-slate-900 hover:text-blue-700 hover:underline font-medium'
                              : 'text-slate-600'
                          }
                        >
                          {row.title}
                        </span>
                        {isSelected && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                            현재 선택됨
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-2 text-center text-slate-600 font-mono text-[11px]">
                      {row.period}
                    </td>
                    <td className="py-3 px-2 text-center text-slate-600">{row.views}</td>
                    <td className="py-3 px-2 text-center text-slate-600 font-mono text-[11px]">
                      {row.registeredAt}
                    </td>
                  </tr>
                );
              })}
              {filteredRows.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    검색 조건에 맞는 채용공고가 없습니다.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer (matching reference UI) */}
        <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
          <span>
            총게시물 <strong>{filteredRows.length}</strong> (샘플 목록)
          </span>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setCurrentPage(p)}
                className={`w-7 h-7 rounded-full text-xs font-semibold transition-colors ${
                  currentPage === p
                    ? 'bg-slate-900 text-white'
                    : 'hover:bg-slate-200 text-slate-600'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          <span>페이지 {currentPage}/109</span>
        </div>
      </div>
    </div>
  );
};
