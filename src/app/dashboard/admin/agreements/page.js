'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import StatTiles from '@/components/ui/StatTiles';
import SegTabs from '@/components/ui/SegTabs';
import { callAction } from '@/lib/actionHandler';
import { fetchAgreementStatus } from '@/app/actions/agreements';
import { formatAgreementDate } from '@/lib/agreements';
import s from './agreements.module.css';

const DOCS = [['ica', 'ICA'], ['aoa', 'AOA'], ['businessStandards', 'Business Standards']];
const GROUP = { none: 'Nothing signed', partial: 'Some missing', resign: 'To sign again', current: 'Up to date' };
const TONE = { none: 'bad', partial: 'todo', resign: 'wait', current: 'good' };
const ACCOUNT = { active: 'Active', invited: 'Invited, not joined yet', pending_approval: 'Waiting for approval', pending_licensing: 'Pending licensing', docs_pending_review: 'Documents in review' };
const ROLE = { owner: 'Owner', admin: 'Admin', it_engineer: 'IT', manager: 'Manager', agent: 'Agent' };
const day = (iso) => (iso ? formatAgreementDate(new Date(iso)) : '');

function detail(p) {
  if (p.group === 'none') return p.legacySignedAt ? `Older single agreement only, signed ${day(p.legacySignedAt)}` : 'No agreement on record';
  const again = p.toResign.length ? `To sign again: ${p.toResign.map(k => DOCS.find(([d]) => d === k)[1]).join(' and ')}` : '';
  if (p.group === 'partial') return [`Missing: ${DOCS.filter(([k]) => !p.docs[k]).map(([, l]) => l).join(', ')}`, again].filter(Boolean).join('. ');
  if (p.group === 'resign') return again;
  return p.resignedAt ? `Signed again ${day(p.resignedAt)}` : 'All three signed';
}

export default function AgreementStatusPage() {
  const [state, setState] = useState({ loading: true });
  const [filter, setFilter] = useState('none');
  const [search, setSearch] = useState('');

  useEffect(() => {
    let cancelled = false;
    callAction(fetchAgreementStatus).then(r => {
      if (cancelled) return;
      setState(r?.success ? { people: r.people } : { error: r?.error === 'Unauthorized' ? 'Only owners and admins can open this screen.' : (r?.error || 'The list could not be loaded.') });
    });
    return () => { cancelled = true; };
  }, []);

  const people = useMemo(() => state.people || [], [state.people]);
  const counts = useMemo(() => {
    const c = { all: people.length, none: 0, partial: 0, resign: 0, current: 0 };
    people.forEach(p => { c[p.group] += 1; });
    return c;
  }, [people]);
  const shown = people.filter(p => (filter === 'all' || p.group === filter)
    && (!search.trim() || `${p.name} ${p.email} ${p.nxtId}`.toLowerCase().includes(search.trim().toLowerCase())));

  const download = () => {
    const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['Name', 'Email', 'NXT ID', 'Role', 'Account', 'Agreements', 'ICA signed', 'AOA signed', 'Business Standards signed', 'Note']]
      .concat(shown.map(p => [p.name, p.email, p.nxtId, ROLE[p.role] || p.role, ACCOUNT[p.status] || p.status, GROUP[p.group], day(p.docs.ica), day(p.docs.aoa), day(p.docs.businessStandards), detail(p)]));
    const blob = new Blob([rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `nxt-agreements-${filter}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (state.loading) return <div><PageHeader title="Agreements" subtitle="Loading" /></div>;
  if (state.error) return <div><PageHeader title="Agreements" subtitle={state.error} /></div>;

  return (
    <div>
      <PageHeader title="Agreements" subtitle="Who has signed the ICA, AOA and Business Standards, and who still has to. Dates are US Eastern." />

      <StatTiles items={[
        { label: 'Nothing signed', value: counts.none, tone: counts.none > 0 ? 'warn' : undefined, onClick: () => setFilter('none'), active: filter === 'none' },
        { label: 'Some missing', value: counts.partial, tone: counts.partial > 0 ? 'amber' : undefined, onClick: () => setFilter('partial'), active: filter === 'partial' },
        { label: 'To sign again', value: counts.resign, tone: counts.resign > 0 ? 'amber' : undefined, onClick: () => setFilter('resign'), active: filter === 'resign' },
        { label: 'Up to date', value: counts.current, tone: 'good', onClick: () => setFilter('current'), active: filter === 'current' },
      ]} />

      <div className={s.bar}>
        <SegTabs label="Show" value={filter} onChange={setFilter} tabs={[
          { key: 'none', label: 'Nothing signed', count: counts.none }, { key: 'partial', label: 'Some missing', count: counts.partial },
          { key: 'resign', label: 'To sign again', count: counts.resign }, { key: 'current', label: 'Up to date', count: counts.current },
          { key: 'all', label: 'Everyone', count: counts.all }]} />
        <input type="search" className={s.search} placeholder="Search by name, email or NXT ID" aria-label="Search people" value={search} onChange={e => setSearch(e.target.value)} />
        <button type="button" className="nxt-btn nxt-btn-sm" onClick={download} disabled={shown.length === 0}>Download this list (CSV)</button>
      </div>

      {shown.length === 0 ? (
        <div className={s.empty}><b>Nobody here</b><span>{search ? 'No one matches that search.' : 'No one is in this group right now.'}</span></div>
      ) : (
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr><th scope="col">Name</th><th scope="col">Account</th>{DOCS.map(([k, l]) => <th key={k} scope="col">{l}</th>)}<th scope="col">Status</th></tr>
            </thead>
            <tbody>
              {shown.map(p => (
                <tr key={p.id}>
                  <th scope="row">
                    <Link href={`/dashboard/team/${p.id}`} className={s.name}>{p.name}</Link>
                    <small>{[p.email, p.nxtId].filter(Boolean).join(' · ')}</small>
                  </th>
                  <td>{ROLE[p.role] || p.role}<small>{ACCOUNT[p.status] || p.status}</small></td>
                  {DOCS.map(([k]) => <td key={k} data-missing={!p.docs[k]}>{p.docs[k] ? day(p.docs[k]) : 'Not signed'}</td>)}
                  <td><em data-tone={TONE[p.group]}>{GROUP[p.group]}</em><small>{detail(p)}</small></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
