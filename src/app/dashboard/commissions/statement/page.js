'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { fetchStatement } from '@/app/actions/chargebacks';
import { statementPeriods } from '@/lib/chargebacks';
import StatementSheet from '@/components/chargebacks/StatementSheet';
import s from './statement.module.css';

// The agent's statement: what was paid, what was charged back, what has been paid back and what is still owed.
// An agent sees their own. Owner, admins and IT can open anyone's with ?agent=<id>.
// "Print or Save as PDF" opens the sheet alone on a clean page (/statement) and starts printing.

const when = (day) => day ? new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';

function Statement() {
  const agentId = useSearchParams().get('agent') || null;
  const [periodKey, setPeriodKey] = useState('all');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    const today = new Date().toISOString().slice(0, 10);
    const p = statementPeriods(today).find(x => x.key === periodKey);
    fetchStatement({ agentId, from: p.from, to: p.to }).catch(() => ({ success: false })).then(r => {
      if (!live) return;
      if (r.success) { setData(r); setError(''); } else setError(r.error || 'Could not load the statement.');
      setLoading(false);
    });
    return () => { live = false; };
  }, [agentId, periodKey]);

  if (error) return <div className={s.page}><p className={s.error} role="alert">{error}</p><Link className="nxt-btn" href="/dashboard/commissions">Back to Commissions</Link></div>;
  if (!data) return <LoadingSpinner label="Loading statement" />;

  const { agent } = data;
  const periods = statementPeriods(data.today);
  const choose = (k) => { if (k !== periodKey) { setLoading(true); setPeriodKey(k); } };
  const printHref = `/statement?period=${periodKey}${agentId ? `&agent=${encodeURIComponent(agentId)}` : ''}`;

  return (
    <div className={s.page}>
      <div className={s.bar}>
        <div>
          <Link className={s.back} href={data.own ? '/dashboard/commissions' : '/dashboard/admin/chargebacks'}>{data.own ? 'Back to Commissions' : 'Back to Chargebacks'}</Link>
          <h1>{data.own ? 'My Statement' : `Statement: ${agent.name}`}</h1>
        </div>
        <div className={s.controls}>
          <div className={s.periods} role="group" aria-label="Period">
            {periods.map(p => <button key={p.key} type="button" aria-pressed={p.key === periodKey} onClick={() => choose(p.key)}>{p.label}</button>)}
          </div>
          <a className="nxt-btn nxt-btn-primary" href={printHref} target="_blank" rel="noopener">Print or Save as PDF</a>
        </div>
      </div>

      <StatementSheet data={data} loading={loading} />
    </div>
  );
}

export default function StatementPage() {
  return <Suspense fallback={<LoadingSpinner label="Loading statement" />}><Statement /></Suspense>;
}
