'use client';

import { useCallback, useRef, useState } from 'react';
import type { ScreeningResult } from '@/lib/algorithm';

const DECISION_STYLE: Record<string, string> = {
  Advance: 'bg-emerald-100 text-emerald-800',
  Pass: 'bg-red-100 text-red-800',
  Maybe: 'bg-amber-100 text-amber-800',
};

const RESULTS_TYPE_STYLE: Record<string, string> = {
  'Results-oriented': 'text-emerald-700',
  'Responsibilities-focused': 'text-red-600',
  Mixed: 'text-amber-700',
};

const DEFAULT_EMAIL = `Subject: Your Application

Dear Candidate,

Thank you for taking the time to apply and for your interest in this position. After careful consideration, we have decided to move forward with other candidates whose experience more closely aligns with our current needs.

We appreciate the time you invested in this process and wish you all the best in your search.

Best regards`;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="py-3 border-b border-slate-100 last:border-0">
      <p className="text-[11px] uppercase tracking-wider text-slate-400 mb-0.5">{label}</p>
      <div className="text-sm text-slate-700 leading-snug">{children}</div>
    </div>
  );
}

function ResultCard({
  result,
  emailDraft,
  showEmail,
  onToggleEmail,
  onEmailChange,
}: {
  result: ScreeningResult;
  emailDraft: string;
  showEmail: boolean;
  onToggleEmail: () => void;
  onEmailChange: (text: string) => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(emailDraft);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const showEmailButton = result.decision === 'Pass' || result.decision === 'Maybe';

  return (
    <div className="bg-white border border-slate-200 overflow-hidden shadow-sm">
      <div className="px-5 py-4 flex items-start justify-between gap-3 border-b border-slate-100">
        <p className="text-sm font-medium text-slate-800 break-all leading-tight">{result.fileName}</p>
        <span className={`shrink-0 text-xs font-semibold px-2.5 py-1 ${DECISION_STYLE[result.decision]}`}>
          {result.decision}
        </span>
      </div>
      <div className="px-5">
        <Row label="Hard Requirements">
          <span className={result.hardRequirements.met ? 'text-emerald-700' : 'text-red-600'}>
            {result.hardRequirements.detail}
          </span>
        </Row>
        <Row label="Relevant Experience">
          {result.relevantExperience.detail}
        </Row>
        <Row label="Results vs. Responsibilities">
          <span className={RESULTS_TYPE_STYLE[result.resultsVsResponsibilities.type]}>
            {result.resultsVsResponsibilities.type}
          </span>
          {' — '}
          {result.resultsVsResponsibilities.detail}
        </Row>
        <Row label="Interesting Fact">
          <span className="text-slate-400 italic">{result.interestingFact}</span>
        </Row>
      </div>

      {showEmailButton && (
        <div className="px-5 pb-4 pt-2">
          <button
            onClick={onToggleEmail}
            className="text-xs px-3 py-1.5 bg-red-100 text-red-700 hover:bg-red-200 font-medium rounded-none transition-colors"
          >
            {showEmail ? 'Hide email draft' : 'Draft rejection email'}
          </button>

          {showEmail && (
            <div className="mt-3">
              <textarea
                className="w-full text-xs text-slate-700 bg-slate-50 border border-slate-200 p-3 resize-none focus:outline-none focus:ring-2 focus:ring-red-200 font-mono leading-relaxed rounded-none"
                rows={10}
                value={emailDraft}
                onChange={e => onEmailChange(e.target.value)}
              />
              <button
                onClick={handleCopy}
                className="mt-2 text-xs px-3 py-1.5 bg-red-500 text-white hover:bg-red-600 font-medium rounded-none transition-colors"
              >
                {copied ? 'Copied!' : 'Copy email'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function Home() {
  const [jdMode, setJdMode] = useState<'text' | 'file'>('text');
  const [jdText, setJdText] = useState('');
  const [jdFile, setJdFile] = useState<File | null>(null);
  const [resumeFiles, setResumeFiles] = useState<File[]>([]);
  const [results, setResults] = useState<ScreeningResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [emailDrafts, setEmailDrafts] = useState<Record<string, string>>({});
  const [showEmails, setShowEmails] = useState<Record<string, boolean>>({});

  const jdInputRef = useRef<HTMLInputElement>(null);
  const resumeInputRef = useRef<HTMLInputElement>(null);

  const addResumes = useCallback((files: FileList | File[]) => {
    const pdfs = Array.from(files).filter(f => f.type === 'application/pdf' || f.name.endsWith('.pdf'));
    setResumeFiles(prev => {
      const names = new Set(prev.map(f => f.name));
      return [...prev, ...pdfs.filter(f => !names.has(f.name))];
    });
  }, []);

  const handleResumeDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    addResumes(e.dataTransfer.files);
  }, [addResumes]);

  const handleJdFileDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file?.type === 'application/pdf' || file?.name.endsWith('.pdf')) setJdFile(file);
  }, []);

  const handleSubmit = async () => {
    setError('');
    setResults([]);
    setEmailDrafts({});
    setShowEmails({});
    setLoading(true);
    try {
      const fd = new FormData();
      if (jdMode === 'text') {
        fd.append('jdText', jdText);
      } else if (jdFile) {
        fd.append('jdFile', jdFile);
      }
      resumeFiles.forEach(f => fd.append('resumes', f));

      const res = await fetch('/api/screen', { method: 'POST', body: fd });
      const text = await res.text();
      let data: { error?: string; results?: ScreeningResult[] };
      try {
        data = JSON.parse(text);
      } catch {
        setError(`Server error (${res.status}): ${text.slice(0, 200)}`);
        return;
      }
      if (data.error) {
        setError(data.error);
      } else if (data.results) {
        setResults(data.results);
        const drafts: Record<string, string> = {};
        data.results.forEach((r: ScreeningResult) => {
          drafts[r.fileName] = DEFAULT_EMAIL;
        });
        setEmailDrafts(drafts);
      }
    } catch (err) {
      setError(`Network error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoading(false);
    }
  };

  const exportToCSV = () => {
    const headers = ['File', 'Decision', 'Hard Requirements', 'Relevant Experience', 'Results vs Responsibilities', 'Interesting Fact'];
    const rows = results.map(r => [
      r.fileName,
      r.decision,
      r.hardRequirements.detail,
      r.relevantExperience.detail,
      `${r.resultsVsResponsibilities.type}: ${r.resultsVsResponsibilities.detail}`,
      r.interestingFact,
    ]);
    const csv = [headers, ...rows]
      .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'screening-results.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const counts = results.reduce<Record<string, number>>(
    (acc, r) => { acc[r.decision] = (acc[r.decision] || 0) + 1; return acc; },
    {}
  );

  const canSubmit = (jdMode === 'text' ? jdText.trim().length > 0 : !!jdFile) && resumeFiles.length > 0 && !loading;

  return (
    <div className="min-h-screen bg-sky-50">
      <div className="max-w-5xl mx-auto px-4 py-10">

        {/* Header */}
        <div className="mb-8">
          <h1 className="text-2xl font-semibold text-slate-900">Job Screener</h1>
          <p className="text-slate-500 mt-1 text-sm">
            Add a job description and upload resumes. Get a decision for each one in seconds.
          </p>
        </div>

        {/* Input grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">

          {/* Job Description */}
          <div className="bg-white border border-slate-200 p-5">
            <p className="text-xs uppercase tracking-wider text-slate-400 mb-3">Job Description</p>
            <div className="flex gap-2 mb-3">
              <button
                onClick={() => setJdMode('text')}
                className={`text-xs px-3 py-1.5 font-medium transition-colors rounded-none ${
                  jdMode === 'text' ? 'bg-red-500 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Paste text
              </button>
              <button
                onClick={() => setJdMode('file')}
                className={`text-xs px-3 py-1.5 font-medium transition-colors rounded-none ${
                  jdMode === 'file' ? 'bg-red-500 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Upload PDF
              </button>
            </div>

            {jdMode === 'text' ? (
              <textarea
                className="w-full h-48 text-sm text-slate-700 bg-slate-50 border border-slate-200 p-3 resize-none focus:outline-none focus:ring-2 focus:ring-red-200 placeholder-slate-400 rounded-none"
                placeholder="Paste the job description here..."
                value={jdText}
                onChange={e => setJdText(e.target.value)}
              />
            ) : (
              <div
                className="h-48 flex flex-col items-center justify-center border-2 border-dashed border-slate-200 cursor-pointer hover:border-red-300 transition-colors"
                onDragOver={e => e.preventDefault()}
                onDrop={handleJdFileDrop}
                onClick={() => jdInputRef.current?.click()}
              >
                <input
                  ref={jdInputRef}
                  type="file"
                  accept=".pdf"
                  className="hidden"
                  onChange={e => e.target.files?.[0] && setJdFile(e.target.files[0])}
                />
                {jdFile ? (
                  <div className="text-center">
                    <p className="text-sm font-medium text-slate-700">{jdFile.name}</p>
                    <button
                      className="text-xs text-slate-400 hover:text-red-500 mt-1 rounded-none"
                      onClick={e => { e.stopPropagation(); setJdFile(null); }}
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div className="text-center text-slate-400">
                    <p className="text-sm">Drop a PDF here</p>
                    <p className="text-xs mt-1">or click to choose</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Resumes */}
          <div className="bg-white border border-slate-200 p-5">
            <p className="text-xs uppercase tracking-wider text-slate-400 mb-3">Resumes</p>
            <div
              className="border-2 border-dashed border-slate-200 p-4 hover:border-red-300 transition-colors cursor-pointer mb-3"
              onDragOver={e => e.preventDefault()}
              onDrop={handleResumeDrop}
              onClick={() => resumeInputRef.current?.click()}
            >
              <input
                ref={resumeInputRef}
                type="file"
                accept=".pdf"
                multiple
                className="hidden"
                onChange={e => e.target.files && addResumes(e.target.files)}
              />
              <div className="text-center text-slate-400">
                <p className="text-sm">Drop PDFs here</p>
                <p className="text-xs mt-1">or click to choose — as many as you want</p>
              </div>
            </div>

            {resumeFiles.length > 0 ? (
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {resumeFiles.map((f, i) => (
                  <div key={f.name} className="flex items-center justify-between bg-slate-50 border border-slate-100 px-3 py-1.5">
                    <p className="text-xs text-slate-600 truncate mr-2">{f.name}</p>
                    <button
                      className="text-slate-300 hover:text-red-500 shrink-0 text-lg leading-none rounded-none"
                      onClick={() => setResumeFiles(prev => prev.filter((_, j) => j !== i))}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 text-center">No resumes added yet</p>
            )}
          </div>
        </div>

        {/* Submit */}
        <button
          onClick={handleSubmit}
          disabled={!canSubmit}
          className="w-full py-3 bg-red-500 text-white text-sm font-medium hover:bg-red-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors rounded-none"
        >
          {loading
            ? 'Screening...'
            : resumeFiles.length > 0
            ? `Screen ${resumeFiles.length} resume${resumeFiles.length !== 1 ? 's' : ''}`
            : 'Screen Resumes'}
        </button>

        {error && (
          <p className="mt-3 text-sm text-red-600 text-center">{error}</p>
        )}

        {/* Results */}
        {results.length > 0 && (
          <div className="mt-8">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-4">
                <h2 className="text-lg font-semibold text-slate-900">Results</h2>
                <div className="flex gap-3 text-xs font-medium">
                  {counts.Advance && <span className="text-emerald-700">{counts.Advance} Advance</span>}
                  {counts.Maybe && <span className="text-amber-700">{counts.Maybe} Maybe</span>}
                  {counts.Pass && <span className="text-red-600">{counts.Pass} Pass</span>}
                </div>
              </div>
              <button
                onClick={exportToCSV}
                className="text-xs px-3 py-1.5 bg-red-500 text-white hover:bg-red-600 font-medium rounded-none transition-colors"
              >
                Export CSV
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {results.map(r => (
                <ResultCard
                  key={r.fileName}
                  result={r}
                  emailDraft={emailDrafts[r.fileName] ?? DEFAULT_EMAIL}
                  showEmail={showEmails[r.fileName] ?? false}
                  onToggleEmail={() => setShowEmails(prev => ({ ...prev, [r.fileName]: !prev[r.fileName] }))}
                  onEmailChange={text => setEmailDrafts(prev => ({ ...prev, [r.fileName]: text }))}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
