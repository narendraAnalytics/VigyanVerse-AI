'use client';

// SCAN EXAM PAPER (phase 1; ../scanexam.txt 5.3): "Pens down! Now photograph your answer pages." The upload screen of a
// paper-mode mock paper: a countdown from the server's upload deadline (30 min after the writing time ENDS), add pages
// (camera or files; each photo is shrunk + checked in the browser first), thumbnails in order (drag, or the arrows on a
// phone), delete a page, a QR code that opens the same screen on a phone, the one-time "Extend 15 min" when 5 minutes or
// less are left, and "Send to my AI examiner". The pages themselves live in Storage; the store keeps only the order.
import clsx from 'clsx';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Camera, ImagePlus, Send, Smartphone, Trash2 } from 'lucide-react';
import QRCode from 'qrcode';
import { useStore } from '@/lib/store';
import {
  addPhotos, clearRejected, closeEmptyPaper, closeMockScreen, markScanSeen, openMockReview, extendUpload, mockExams, movePage, PAPER_INFO, refreshUploads, removePage, sendToExaminer,
} from '@/lib/mock-exam-store';
import { PROBLEM_NOTE, type ScanProblem } from '@/lib/scan-upload';
import { TeacherAvatar } from '@/components/mascot/Teachers';
import { ScanSteps, useScanPolling } from './ScanStatus';
import { ExaminerDesk, paperTeachers } from './ExaminerDesk';
import './scan.css';

const PROBLEM_TAG: Record<ScanProblem, string> = { dark: 'A bit dark', blurred: 'A bit blurred', small: 'A bit small' };
/** The phone link: always the live site (a phone cannot open the laptop's localhost). */
const SITE = process.env.NEXT_PUBLIC_APP_URL && !/localhost|127\.0\.0\.1/.test(process.env.NEXT_PUBLIC_APP_URL)
  ? process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '') : 'https://vigyanverseai.live';

function useSecondsLeft(deadline: string | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  return deadline ? Math.max(0, Math.round((new Date(deadline).getTime() - now) / 1000)) : null;
}

export function ScanUpload() {
  const s = useStore(mockExams);
  const p = s.paper!;
  const left = useSecondsLeft(s.uploadDeadline);
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const [confirm, setConfirm] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const sending = s.phase === 'sending';
  const timeUp = left === 0;

  // Pages added on the phone appear here: re-read the list every 12 s while the page is visible.
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') void refreshUploads(); }, 12_000);
    const onShow = () => { if (document.visibilityState === 'visible') void refreshUploads(); };
    document.addEventListener('visibilitychange', onShow);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onShow); };
  }, []);

  // Time up: send what is there, in the student's order (the server would otherwise send them oldest first).
  const autoSent = useRef(false);
  useEffect(() => {
    if (timeUp && !autoSent.current && s.pages.length && !s.adding) { autoSent.current = true; void sendToExaminer(); }
  }, [timeUp, s.pages.length, s.adding]);

  const pick = (list: FileList | null) => { if (list?.length) void addPhotos([...list]); };
  const mm = left === null ? '--' : String(Math.floor(left / 60)), ss = left === null ? '--' : String(left % 60).padStart(2, '0');
  const stage = left === null || left > 600 ? 'is-calm' : left > 300 ? 'is-soon' : 'is-last';
  const title = p.paper === 'chapter' && p.chapter_number ? `Written test: Chapter ${p.chapter_number}` : `${PAPER_INFO[p.paper].title} paper`;

  return (
    <>
      <div className="mock-bar">
        <span className="mock-bar-title">{title} · {s.pages.length} page{s.pages.length === 1 ? '' : 's'}</span>
        <span className={clsx('test-timer', stage)} aria-label={`${mm} minutes ${ss} seconds left to upload`}>
          <span aria-hidden className="test-timer-dot" />{mm}:{ss}
        </span>
        <button type="button" className="mock-btn" disabled={!s.pages.length || !!s.adding || sending} onClick={() => setConfirm(true)}>
          <Send className="h-4 w-4" aria-hidden /> {sending ? 'Sending...' : 'Send to my AI examiner'}
        </button>
      </div>
      <div className="mock-sheet scan-sheet">
        <h2 className="scan-title">Pens down! Now photograph your answer pages.</h2>
        <p className="scan-lead">
          Photograph every page you wrote, in order, flat and in good light. A page you do not send is not marked, so its
          answers get 0; empty pages need not be sent. You have until the timer ends
          {left !== null && left > 0 ? ` (${mm} min)` : ''}. Then press <b>Send to my AI examiner</b>.
        </p>

        {left !== null && left > 0 && left <= 300 && (
          <div className="scan-warn" role="alert">
            <b>5 minutes left to upload</b>
            {!s.uploadExtended
              ? <button type="button" className="mock-btn" onClick={() => void extendUpload()}>Extend 15 min</button>
              : <span> (extended once already)</span>}
          </div>
        )}
        {timeUp && !s.pages.length && (
          <p className="scan-warn" role="alert">Time is up. No pages were added, so this paper ends without marks.</p>
        )}

        <div className="scan-add">
          <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1}
            onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
          <input ref={files} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1}
            onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
          <button type="button" className="mock-btn" disabled={timeUp || sending} onClick={() => camera.current?.click()}>
            <Camera className="h-4 w-4" aria-hidden /> Take a photo
          </button>
          <button type="button" className="mock-btn is-soft" disabled={timeUp || sending} onClick={() => files.current?.click()}>
            <ImagePlus className="h-4 w-4" aria-hidden /> Choose photos
          </button>
          {s.adding > 0 && <span className="scan-busy" aria-live="polite">Checking and uploading {s.adding} photo{s.adding > 1 ? 's' : ''}...</span>}
        </div>

        {s.rejected && (
          <div className="scan-retake" role="alert">
            <p><b>Take it again.</b> {PROBLEM_NOTE[s.rejected]}</p>
            <p className="text-xs opacity-75">If the next photo is still not clear, we keep it anyway.</p>
            <button type="button" className="mock-link" onClick={clearRejected}>OK</button>
          </div>
        )}
        {s.note && <p className="mock-confirm" role="alert">{s.note}</p>}

        {s.pages.length > 0 ? (
          <ol className="scan-pages" aria-label="Your pages in order">
            {s.pages.map((pg, i) => (
              <li key={pg.key} className={clsx('scan-page', drag === i && 'is-drag')} draggable={!sending}
                onDragStart={(e) => { setDrag(i); e.dataTransfer.effectAllowed = 'move'; }}
                onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
                onDrop={(e) => { e.preventDefault(); if (drag !== null) movePage(drag, i); setDrag(null); }}
                onDragEnd={() => setDrag(null)}>
                <span className="scan-page-no">Page {i + 1}</span>
                {pg.thumb
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={pg.thumb} alt={`Page ${i + 1}`} className="scan-thumb" draggable={false} />
                  : <span className="scan-thumb is-empty" aria-label={`Page ${i + 1}`}>Page {i + 1}</span>}
                {pg.problem && <span className="scan-page-tag">{PROBLEM_TAG[pg.problem]}</span>}
                <span className="scan-page-tools">
                  <button type="button" aria-label={`Move page ${i + 1} earlier`} disabled={i === 0 || sending} onClick={() => movePage(i, i - 1)}><ArrowLeft className="h-4 w-4" aria-hidden /></button>
                  <button type="button" aria-label={`Delete page ${i + 1}`} disabled={sending || timeUp} onClick={() => void removePage(pg.key)}><Trash2 className="h-4 w-4" aria-hidden /></button>
                  <button type="button" aria-label={`Move page ${i + 1} later`} disabled={i === s.pages.length - 1 || sending} onClick={() => movePage(i, i + 1)}><ArrowRight className="h-4 w-4" aria-hidden /></button>
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="scan-empty">No pages yet. Add your first answer page.</p>
        )}
        {!s.pages.length && !s.adding && <CloseEmpty />}
        {s.pages.length > 1 && <p className="scan-hint">Drag a page (or use the arrows) to put the pages in the order you wrote them.</p>}

        <PhoneHandOff attemptId={p.attempt_id} />

        {confirm && !sending && (
          <div className="scan-confirm" role="group" aria-label="Send your pages?">
            <p>Send {s.pages.length} page{s.pages.length === 1 ? '' : 's'} to your AI examiner? You cannot add pages after this.</p>
            <div className="scan-confirm-actions">
              <button type="button" className="mock-btn" disabled={!s.pages.length || !!s.adding} onClick={() => { setConfirm(false); void sendToExaminer(); }}>Yes, send my pages</button>
              <button type="button" className="mock-btn is-soft" onClick={() => setConfirm(false)}>Not yet</button>
            </div>
          </div>
        )}
        <div className="scan-foot">
          <button type="button" className="mock-btn" disabled={!s.pages.length || !!s.adding || sending} onClick={() => setConfirm(true)}>
            <Send className="h-4 w-4" aria-hidden /> {sending ? 'Sending...' : 'Send to my AI examiner'}
          </button>
          <button type="button" className="mock-link" onClick={closeMockScreen}>Close for now (your pages are kept until the timer ends)</button>
        </div>
      </div>
    </>
  );
}

/** Laptop: a QR code that opens this paper's upload screen on the student's phone (hidden on phones). */
function PhoneHandOff({ attemptId }: { attemptId: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    // Dev only: opened by the PC's network address (http://192.168.x.x:3000), the QR points at this dev server so a phone
    // on the same Wi-Fi can test the upload. Otherwise (and always on the live site) it points at the live site.
    const here = window.location;
    const devLan = process.env.NODE_ENV === 'development' && !/^(localhost|127.0.0.1)$/.test(here.hostname);
    QRCode.toDataURL(`${devLan ? here.origin : SITE}/exams?upload=${attemptId}`, { margin: 1, width: 168, color: { dark: '#3b2a1a', light: '#fffdf6' } })
      .then((d) => { if (live) setSrc(d); }).catch(() => {});
    return () => { live = false; };
  }, [attemptId]);
  return (
    <section className="scan-phone" aria-label="Upload from your phone">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="QR code: open this paper's upload page on your phone" width={168} height={168} /> : <span className="scan-qr-wait" />}
      <div>
        <p className="scan-phone-title"><Smartphone className="mr-1 inline h-4 w-4" aria-hidden />Photos on your phone?</p>
        <p>Scan this code with your phone camera to add pages from it. They appear here in a few seconds.</p>
        <p className="text-sm opacity-75">or open vigyanverseai.live on your phone → Exam Hall → Upload my pages</p>
      </div>
    </section>
  );
}

/**
 * Owner 2026-12-15: a paper handed in with no pages can be closed at once (asks once): no result, no refund, and the
 * student can start a new paper. Shown only while there are 0 pages.
 */
function CloseEmpty() {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!ask) {
    return (
      <p className="scan-close-empty">
        Handed in by mistake, or nothing to send?{' '}
        <button type="button" className="mock-link" onClick={() => setAsk(true)}>Close this paper (no refund)</button>
      </p>
    );
  }
  return (
    <div className="scan-close-ask" role="group" aria-label="Close this paper?">
      <p>Close this paper without sending any pages? It will have <b>no result</b> and the fee is <b>not refunded</b>. You can then start a new paper.</p>
      <div className="mock-card-actions">
        <button type="button" className="mock-btn" disabled={busy} onClick={async () => { setBusy(true); await closeEmptyPaper(); setBusy(false); setAsk(false); }}>
          {busy ? 'Closing...' : 'Yes, close it'}
        </button>
        <button type="button" className="mock-btn is-soft" disabled={busy} onClick={() => setAsk(false)}>No, keep it</button>
      </div>
    </div>
  );
}

/** After "Send" (scanexam.txt 5.4). The live status card (Reading your pages 3 of 12 ...) comes in the Exam Hall. */

export function ScanSent() {
  const s = useStore(mockExams);
  const t = paperTeachers(s.paper?.paper ?? '', s.paper?.questions[0]?.subject);
  useScanPolling();
  const a = s.attempts.find((x) => x.id === s.paper?.attempt_id);
  const who = t.length > 1
    ? `${t.slice(0, -1).map((x) => x.title).join(', ')} and ${t[t.length - 1].title}, your AI teachers, have`
    : `${t[0].title}, your AI ${t[0].subject} teacher, has`;
  return (
    <div className="mock-sheet scan-sheet scan-sent">
      <div className="mock-stamp" aria-hidden>RECEIVED</div>
      {!a && <div className="scan-teachers" aria-hidden>{t.map((x) => <TeacherAvatar key={x.id} teacher={x.id} size={52} />)}</div>}
      <h2 className="scan-title">Pens down, well done!</h2>
      <p className="scan-lead">
        {who} collected your answer book{s.sentPages ? ` (${s.sentPages} page${s.sentPages > 1 ? 's' : ''})` : ''}.
        Your AI examiner is now marking it page by page against the CBSE marking scheme. Your result will appear right
        here, usually within 15 minutes. You can close this page.
      </p>
      {a && <ExaminerDesk a={a} teachers={t} />}
      {a && <ScanSteps a={a} />}
      <p className="text-xs opacity-70">Practice marks from an AI examiner. Not an official CBSE result.</p>
      <div className="scan-foot">
        {a?.status === 'done' && <button type="button" className="mock-btn" onClick={() => { markScanSeen(a.id); void openMockReview(a.id); }}>See my result</button>}
        <button type="button" className="mock-btn" onClick={closeMockScreen}>Back to the Exam Hall</button>
      </div>
    </div>
  );
}
