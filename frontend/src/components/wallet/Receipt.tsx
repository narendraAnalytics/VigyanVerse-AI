'use client';

// Monthly credits receipt (owner 2026-12-02): "like a realistic school fees receipt", with Save as PDF.
// Numbers come from the student's own wallet_ledger rows (lib/receipt.ts groups them); the closing balance is the
// ledger's. The PDF is a clean A4 page opened in a new tab with the print window (same pattern as saveNotebook).
import { useEffect } from 'react';
import { ChevronLeft, ChevronRight, Download, Loader2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useStore } from '@/lib/store';
import { usePreview } from '@/components/book/page-context';
import { loadReceiptMonth, loadReceiptMonths, receiptView, wallet } from '@/lib/wallet-store';
import { amountInWords, buildReceipt, monthKey, monthLabel, receiptNumber, type Receipt, type ReceiptLine } from '@/lib/receipt';

const ISSUER = { name: 'VigyanVerse AI', tag: 'Online learning for Class 10 Science', site: 'vigyanverseai.live', email: 'admin@vigyanverseai.live' };
const FOOT = 'This is a computer-generated statement of your credits, not a tax invoice. No signature needed.';
const LIVE_NOTE = 'This month so far: it updates after every use and top-up, and is final when the month ends.';
const thisMonth = () => monthKey(new Date().toISOString());

/** 40.00 (receipt style: always two decimals, Indian grouping). */
const amt = (paise: number) => (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const today = () => new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export function ReceiptTab() {
  const preview = usePreview();
  const { user, profile } = useAuth();
  const v = useStore(receiptView);
  const balance = useStore(wallet).balancePaise;
  // Live (owner 2026-12-06): opening the tab always reads the months again (a new month appears, this month is fresh) ...
  useEffect(() => { if (!preview && user) void loadReceiptMonths(); }, [preview, user]);
  // ... and while this month is on screen, every change of the balance (a charge, refund or top-up) refreshes it.
  useEffect(() => {
    const m = receiptView.get().month;
    if (!preview && user && m && m === thisMonth()) void loadReceiptMonth(m, true);
  }, [preview, user, balance]);

  if (v.error) return <p className="mt-3 text-pencil">{v.error}</p>;
  if (!v.month) return <div className="mt-3 h-72 animate-pulse rounded-lg bg-ink/10" />;

  const i = v.months.indexOf(v.month);
  const older = v.months[i + 1];
  const newer = i > 0 ? v.months[i - 1] : undefined;
  const receipt = buildReceipt(v.rows, v.openingPaise);
  const number = receiptNumber(user?.id ?? '', v.month);
  const name = profile?.display_name || 'Student';
  const live = v.month === thisMonth();

  return (
    <div className="mt-3">
      <div className="mb-3 flex items-center justify-between gap-2">
        <button type="button" disabled={!older} onClick={() => older && void loadReceiptMonth(older)} aria-label="Earlier month"
          className="rounded-full p-1.5 text-ink-soft hover:bg-ink/5 disabled:opacity-30"><ChevronLeft className="h-5 w-5" /></button>
        <span className="flex flex-col items-center leading-tight">
          <span className="font-display text-lg">{monthLabel(v.month)}</span>
          {live && (
            <span className="mt-0.5 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#1f5e3a]">
              <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-[#2f8a55]" />This month so far · live
            </span>
          )}
        </span>
        <button type="button" disabled={!newer} onClick={() => newer && void loadReceiptMonth(newer)} aria-label="Later month"
          className="rounded-full p-1.5 text-ink-soft hover:bg-ink/5 disabled:opacity-30"><ChevronRight className="h-5 w-5" /></button>
      </div>

      <div className={v.loading ? 'pointer-events-none opacity-50 transition-opacity' : 'transition-opacity'}>
        <ReceiptPaper receipt={receipt} number={number} name={name} month={v.month} live={live} />
      </div>

      <div className="mt-3 flex items-center justify-end gap-3">
        {v.loading && <Loader2 aria-hidden className="h-4 w-4 animate-spin text-ink-faint" />}
        <button type="button" disabled={v.loading} onClick={() => saveReceiptPdf(receipt, number, name, v.month!, live)}
          className="inline-flex items-center gap-1.5 rounded-full border border-ink/25 px-3.5 py-1.5 text-sm font-semibold hover:bg-ink/5 disabled:opacity-40">
          <Download aria-hidden className="h-4 w-4" /> Save as PDF
        </button>
      </div>
    </div>
  );
}

function ReceiptPaper({ receipt, number, name, month, live }: { receipt: Receipt; number: string; name: string; month: string; live: boolean }) {
  return (
    <article className="fee-receipt" aria-label={`Credits receipt for ${monthLabel(month)}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.png" alt="" aria-hidden className="fee-receipt-watermark" />
      <header className="flex items-start gap-3 border-b-2 border-double border-[#7a5a2b]/60 pb-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="" className="h-11 w-11 shrink-0 rounded-full border border-[#7a5a2b]/40 bg-white/60 object-contain p-0.5" />
        <div className="min-w-0 flex-1">
          <p className="font-display text-xl leading-tight tracking-wide text-[#3b2a12]">{ISSUER.name.toUpperCase()}</p>
          <p className="text-[11px] text-[#6b5434]">{ISSUER.tag}</p>
          <p className="text-[11px] text-[#6b5434]">{ISSUER.site} · {ISSUER.email}</p>
        </div>
        <p className="shrink-0 rounded border border-[#8b2b22]/60 px-1.5 py-0.5 text-[10px] font-bold tracking-[0.14em] text-[#8b2b22]">CREDITS RECEIPT</p>
      </header>

      <dl className="grid grid-cols-2 gap-x-3 gap-y-0.5 border-b border-[#7a5a2b]/40 py-2 text-[12px] text-[#3b2a12]">
        <div><dt className="inline text-[#6b5434]">Receipt No: </dt><dd className="inline font-semibold tabular-nums">{number}</dd></div>
        <div className="text-right"><dt className="inline text-[#6b5434]">Date: </dt><dd className="inline">{today()}</dd></div>
        <div><dt className="inline text-[#6b5434]">Student: </dt><dd className="inline font-semibold">{name}</dd></div>
        <div className="text-right"><dt className="inline text-[#6b5434]">Month: </dt><dd className="inline">{monthLabel(month)}{live ? ' (so far)' : ''}</dd></div>
      </dl>

      <table className="w-full border-collapse text-[12.5px] text-[#2b1f0e]">
        <thead>
          <tr className="border-b border-[#7a5a2b]/50 text-left text-[11px] uppercase tracking-wider text-[#6b5434]">
            <th className="w-14 py-1.5 pr-2 font-semibold">S.No</th>
            <th className="py-1.5 pl-1 font-semibold">Particulars</th>
            <th className="w-10 py-1.5 text-right font-semibold">Qty</th>
            <th className="w-24 py-1.5 text-right font-semibold">Amount (₹)</th>
          </tr>
        </thead>
        <tbody>
          {/* Two top-ups on the same day have the same label: key by position (the list is rebuilt per month). */}
          {receipt.lines.map((l, n) => <Line key={n} line={l} n={n + 1} />)}
          {receipt.empty && (
            <tr className="border-b border-dotted border-[#7a5a2b]/35"><td /><td colSpan={3} className="py-1.5 italic text-[#6b5434]">No credits used this month.</td></tr>
          )}
        </tbody>
        <tfoot>
          <tr className="border-y-2 border-double border-[#7a5a2b]/60 font-bold">
            <td />
            <td className="py-2 tracking-wide">CLOSING BALANCE</td>
            <td />
            <td className="py-2 text-right tabular-nums">{amt(receipt.closingPaise)}</td>
          </tr>
        </tfoot>
      </table>

      <p className="mt-2 text-[12px] text-[#3b2a12]"><span className="text-[#6b5434]">Amount in words: </span><span className="font-semibold italic">{amountInWords(receipt.closingPaise)}</span></p>

      <footer className="mt-3 flex items-end justify-between gap-3">
        <p className="max-w-[62%] text-[10.5px] leading-snug text-[#6b5434]">{live && <span className="mb-1 block font-semibold text-[#1f5e3a]">{LIVE_NOTE}</span>}{FOOT}</p>
        <span aria-hidden className="fee-receipt-seal">VIGYANVERSE<br /><span className="text-[13px]">★ AI ★</span><br />CREDITS</span>
      </footer>
    </article>
  );
}

function Line({ line, n }: { line: ReceiptLine; n: number }) {
  return (
    <tr className="border-b border-dotted border-[#7a5a2b]/35">
      <td className="py-1.5 tabular-nums text-[#6b5434]">{n}</td>
      <td className={line.sub ? "py-1.5 pl-6 pr-2 text-[#4a3a22]" : "py-1.5 pl-1 pr-2 font-semibold"}>{line.sub && <span aria-hidden className="mr-1 text-[#7a5a2b]/70">↳</span>}{line.label}</td>
      <td className="py-1.5 text-right tabular-nums">{line.qty ?? ''}</td>
      <td className={line.sign === '+' ? 'py-1.5 text-right tabular-nums text-[#1f5e3a]' : 'py-1.5 text-right tabular-nums'}>
        {line.sign === '+' ? '+ ' : line.sign === '-' ? '− ' : ''}{amt(line.paise)}
      </td>
    </tr>
  );
}

// ---------------------------------------------------------------------------
// Save as PDF: a clean A4 receipt in a new tab, the print window opens by itself ("Save as PDF").
// ---------------------------------------------------------------------------
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

export function saveReceiptPdf(receipt: Receipt, number: string, name: string, month: string, live = false) {
  const logo = `${window.location.origin}/logo.png`;
  const rows = receipt.lines.map((l, i) => `<tr><td class="n">${i + 1}</td><td class="${l.sub ? 'sub' : 'main'}">${l.sub ? '&#8627; ' : ''}${esc(l.label)}</td><td class="r">${l.qty ?? ''}</td>`
    + `<td class="r${l.sign === '+' ? ' plus' : ''}">${l.sign === '+' ? '+ ' : l.sign === '-' ? '&minus; ' : ''}${amt(l.paise)}</td></tr>`).join('')
    + (receipt.empty ? '<tr><td></td><td colspan="3" class="none">No credits used this month.</td></tr>' : '');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Credits receipt ${esc(monthLabel(month))} - VigyanVerse AI</title>
<style>
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; }
  body { font: 14px/1.5 Georgia, 'Times New Roman', serif; color: #2b1f0e; margin: 0; background: #fff; }
  .sheet { position: relative; max-width: 720px; margin: 24px auto; padding: 28px 32px; background: #fffaf0; border: 1.5px solid #7a5a2b;
    outline: 1px solid #7a5a2b; outline-offset: -7px; -webkit-print-color-adjust: exact; print-color-adjust: exact; overflow: hidden; }
  .wm { position: absolute; left: 50%; top: 52%; width: 300px; transform: translate(-50%, -50%); opacity: .06; }
  header { display: flex; gap: 14px; align-items: center; border-bottom: 3px double #7a5a2b; padding-bottom: 10px; position: relative; }
  header img { width: 64px; height: 64px; border-radius: 50%; border: 1px solid #b89c6e; }
  h1 { font-size: 24px; letter-spacing: .06em; margin: 0; color: #3b2a12; }
  .tag, .contact { margin: 0; font-size: 12px; color: #6b5434; }
  .title { margin-left: auto; border: 1.5px solid #8b2b22; color: #8b2b22; font: bold 12px/1 Arial, sans-serif; letter-spacing: .18em; padding: 6px 9px; }
  .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 16px; padding: 10px 0; border-bottom: 1px solid #b89c6e; font-size: 13px; position: relative; }
  .meta .r { text-align: right; } .k { color: #6b5434; } .meta b { font-weight: bold; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; position: relative; font-size: 13.5px; }
  th { text-align: left; font: bold 11px/1 Arial, sans-serif; letter-spacing: .08em; text-transform: uppercase; color: #6b5434; padding: 9px 4px; border-bottom: 1px solid #7a5a2b; }
  td { padding: 8px 4px; border-bottom: 1px dotted #b89c6e; } .n { width: 44px; color: #6b5434; }
  .r { text-align: right; font-variant-numeric: tabular-nums; } th.r { text-align: right; } .plus { color: #1f5e3a; } .none { font-style: italic; color: #6b5434; }
  td.sub { padding-left: 26px; color: #4a3a22; } td.main { font-weight: 600; }
  tfoot td { font-weight: bold; border-top: 3px double #7a5a2b; border-bottom: 3px double #7a5a2b; padding: 10px 4px; letter-spacing: .04em; }
  .words { margin: 12px 0 0; font-size: 13px; position: relative; } .words i { font-weight: bold; }
  footer { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 26px; position: relative; }
  footer p { max-width: 62%; font-size: 11.5px; color: #6b5434; margin: 0; }
  .seal { width: 104px; height: 104px; border-radius: 50%; border: 3px double #8b2b22; color: #8b2b22; display: flex; align-items: center; justify-content: center;
    text-align: center; font: bold 10px/1.35 Arial, sans-serif; letter-spacing: .12em; transform: rotate(-12deg); opacity: .8; }
</style></head><body>
<div class="sheet">
  <img class="wm" src="${logo}" alt="">
  <header><img src="${logo}" alt="VigyanVerse AI logo"><div><h1>${ISSUER.name.toUpperCase()}</h1><p class="tag">${ISSUER.tag}</p>
    <p class="contact">${ISSUER.site} · ${ISSUER.email}</p></div><span class="title">CREDITS RECEIPT</span></header>
  <div class="meta"><div><span class="k">Receipt No:</span> <b>${esc(number)}</b></div><div class="r"><span class="k">Date:</span> ${esc(today())}</div>
    <div><span class="k">Student:</span> <b>${esc(name)}</b></div><div class="r"><span class="k">Month:</span> ${esc(monthLabel(month))}${live ? ' (so far)' : ''}</div></div>
  <table><thead><tr><th>S.No</th><th>Particulars</th><th class="r">Qty</th><th class="r">Amount (&#8377;)</th></tr></thead>
    <tbody>${rows}</tbody>
    <tfoot><tr><td></td><td>CLOSING BALANCE</td><td></td><td class="r">${amt(receipt.closingPaise)}</td></tr></tfoot></table>
  <p class="words"><span class="k">Amount in words:</span> <i>${esc(amountInWords(receipt.closingPaise))}</i></p>
  <footer><p>${live ? `<b style="color:#1f5e3a">${esc(LIVE_NOTE)}</b><br>` : ''}${FOOT}</p><div class="seal">VIGYANVERSE<br>&#9733; AI &#9733;<br>CREDITS</div></footer>
</div>
<script>window.onload = () => setTimeout(() => window.print(), 400);</script>
</body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const w = window.open(url, '_blank');
  if (!w) {
    // Pop-ups blocked: download the page instead (it opens in any browser and prints from there).
    const a = document.createElement('a');
    a.href = url;
    a.download = `credits-receipt-${month}.html`;
    a.click();
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
