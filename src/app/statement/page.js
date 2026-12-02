'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { fetchStatement } from '@/app/actions/chargebacks';
import { statementPeriods } from '@/lib/chargebacks';
import StatementSheet from '@/components/chargebacks/StatementSheet';
import s from './print.module.css';

// The statement alone on a clean page, for printing or saving as a PDF.
// It sits outside the dashboard so no menu or page frame is printed. The server still checks who is asking:
// an agent gets only their own statement.

function PrintStatement() {
  const params = useSearchParams();
  const agentId = params.get('agent') || null;
  const periodKey = params.get('period') || 'all';
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    const today = new Date().toISOString().slice(0, 10);
    const all = statementPeriods(today);
    const p = all.find(x => x.key === periodKey) || all[0];
    fetchStatement({ agentId, from: p.from, to: p.to }).catch(() => ({ success: false })).then(r => {
      if (!live) return;
      if (r.success) setData(r); else setError(r.error === 'Unauthorized' ? 'Sign in to the back office to open your statement.' : (r.error || 'Could not load the statement.'));
    });
    return () => { live = false; };
  }, [agentId, periodKey]);

  // Start printing once the sheet and its logo are on the page.
  useEffect(() => {
    if (!data) return undefined;
    document.title = `NXT Statement - ${data.agent.name} - ${data.period.to}`;
    const t = setTimeout(() => window.print(), 700);
    return () => clearTimeout(t);
  }, [data]);

  if (error) return <div className={s.page}><p className={s.error} role="alert">{error}</p><Link className="nxt-btn" href="/dashboard/commissions/statement">Back to the Back Office</Link></div>;
  if (!data) return <div className={s.page}><p className={s.wait}>Preparing your statement…</p></div>;

  return (
    <div className={s.page}>
      <div className={s.bar}>
        <span>If the print window did not open, use the button. Choose “Save as PDF” as the printer to keep a copy.</span>
        <button type="button" className="nxt-btn nxt-btn-primary" onClick={() => window.print()}>Print or Save as PDF</button>
      </div>
      <StatementSheet data={data} />
    </div>
  );
}

export default function StatementPrintPage() {
  return <Suspense fallback={null}><PrintStatement /></Suspense>;
}
