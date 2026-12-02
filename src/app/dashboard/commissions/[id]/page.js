"use client";

import React, { useState, useEffect, useCallback } from 'react';
import BackLink from '@/components/ui/BackLink';
import { fetchAgentDirectory } from '@/app/actions/directory';
import { useRouter, useParams } from 'next/navigation';
import { useUser } from '@/context/UserContext';
import { fetchCommissionDetail } from '@/app/actions/commissions';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import PageHeader from '@/components/ui/PageHeader';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import EmptyState from '@/components/ui/EmptyState';
import CommissionWaterfall from '@/components/CommissionWaterfall';
import ChargebackModal from '@/components/chargebacks/ChargebackModal';
import { fetchCommissionChargebacks } from '@/app/actions/chargebacks';
import { reasonLabel } from '@/lib/chargebacks';
import Link from 'next/link';

const dn = (a) => [a?.first_name, a?.middle_name, a?.last_name].filter(Boolean).join(' ') || a?.full_name || a?.name || a?.email || '';

export default function CommissionDetail() {
  const router = useRouter();
  const params = useParams();
  const { userProfile } = useUser();

  const [commission, setCommission] = useState(null);
  const [overrides, setOverrides] = useState([]);
  const [deal, setDeal] = useState(null);
  const [carrier, setCarrier] = useState(null);
  const [agent, setAgent] = useState(null);
  const [charge, setCharge] = useState({ canRecord: false, chargebacks: [] });   // chargebacks on this policy
  const [recording, setRecording] = useState(false);
  const loadCharge = useCallback(() => {
    if (!params.id) return;
    fetchCommissionChargebacks(params.id).catch(() => ({ success: false })).then(r => { if (r.success) setCharge(r); });
  }, [params.id]);
  useEffect(() => { loadCharge(); }, [loadCharge]);
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async () => {
    if (!userProfile || !params.id) return;
    setIsLoading(true);
    try {
      const commissionId = params.id;
      // Everything comes from the server, which checks who may see this commission.
      const res = await fetchCommissionDetail(commissionId);
      if (!res.success) { setIsLoading(false); return; }
      setCommission(res.commission);
      setDeal(res.deal); setCarrier(res.carrier); setAgent(res.agent);
      let oList = res.overrides;
      // Names and levels for the split view (display only). If a profile cannot be read, the ID is shown.
      if (oList.length > 0) {
        const dir = await fetchAgentDirectory();
        const byId = {}; (dir.success ? dir.agents : []).forEach(a => { byId[a.id] = a; });
        oList.forEach(o => { const b = byId[o.beneficiaryAgentId]; if (b) { o.beneficiaryName = dn(b); o.beneficiaryLevel = b.contractLevel || null; } });
      }
      oList.sort((a, b) => (b.beneficiaryHierarchyPath || '').length - (a.beneficiaryHierarchyPath || '').length);
      setOverrides(oList);

    } catch (err) {
      // silenced
    }
    setIsLoading(false);
  }, [userProfile, params.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadData();
  }, [loadData]);

  const formatCurrency = (val) => {
    if (val == null) return '--';
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val);
  };

  if (isLoading) return <div style={{display:'flex',justifyContent:'center',alignItems:'center',minHeight:'40vh'}}><LoadingSpinner label="Loading..." /></div>;
  if (!commission) return (
    <div>
      <BackLink href="/dashboard/commissions">Back to Commissions</BackLink>
      <div style={{ padding: '48px 24px', textAlign: 'center', background: '#fff', borderRadius: 24 }}>
        <p style={{ margin: '0 0 6px', fontSize: 20, fontWeight: 600, color: 'var(--brand-navy)' }}>This commission could not be opened</p>
        <p style={{ margin: '0 0 18px', color: 'var(--text-secondary)' }}>It may have been removed, or it belongs to someone outside your team.</p>
        <button type="button" className="nxt-btn" onClick={loadData}>Try Again</button>
      </div>
    </div>
  );

  return (
    <div>
      <BackLink href="/dashboard/commissions">Back to Commissions</BackLink>

      <PageHeader
        title="Commission Details"
        subtitle="Transaction break-down and override tree"
        actions={
          <span style={{
            backgroundColor: commission.status === 'paid' ? 'rgba(47, 168, 79, 0.1)' : 'rgba(227, 169, 74, 0.1)',
            color: commission.status === 'paid' ? 'var(--status-success, #2FA84F)' : 'var(--brand-gold)',
            padding: '6px 16px', borderRadius: '999px', fontSize: 'var(--text-secondary)', fontWeight: '600'
          }}>
            {commission.needsRateReview ? 'NEEDS REVIEW' : commission.status.toUpperCase()}
          </span>
        }
      />

      {(charge.chargebacks.length > 0 || charge.canRecord) && (
        <div style={{ marginBottom: 'var(--space-3)', padding: '16px 20px', borderRadius: 20, background: charge.chargebacks.some(c => c.status === 'open') ? '#FEF3F2' : '#fff', boxShadow: charge.chargebacks.some(c => c.status === 'open') ? 'none' : 'var(--shadow-card)' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ flex: '1 1 320px' }}>
              <p style={{ margin: 0, fontSize: 17, fontWeight: 600, color: charge.chargebacks.some(c => c.status === 'open') ? '#B42318' : 'var(--brand-navy)' }}>
                {charge.chargebacks.length > 0 ? 'This policy has been charged back' : 'No chargeback on this policy'}
              </p>
              <p style={{ margin: '2px 0 0', fontSize: 15, color: 'var(--text-secondary)' }}>
                {charge.chargebacks.some(c => c.status === 'open') ? 'The client cancelled after the commission was paid, so it has to be paid back.' : charge.chargebacks.length > 0 ? 'A chargeback was recorded on this policy and has since been waived.' : 'If the client cancels after the commission was paid, record the chargeback here.'}
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {charge.chargebacks.length > 0 && <Link className="nxt-btn nxt-btn-sm" href={charge.canRecord ? '/dashboard/admin/chargebacks' : '/dashboard/commissions/statement'}>{charge.canRecord ? 'All Chargebacks' : 'My Statement'}</Link>}
              {charge.canRecord && <button type="button" className="nxt-btn nxt-btn-sm nxt-btn-primary" onClick={() => setRecording(true)}>Record a Chargeback</button>}
            </div>
          </div>
          {charge.chargebacks.length > 0 && (
            <ul style={{ listStyle: 'none', margin: '12px 0 0', padding: 0, display: 'grid', gap: 6 }}>
              {charge.chargebacks.map(c => (
                <li key={c.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 16, padding: '10px 14px', borderRadius: 12, background: '#fff', fontSize: 15 }}>
                  <span><b style={{ color: 'var(--brand-navy)' }}>{c.agentName}</b>, {c.kind === 'override' ? 'override' : 'commission'}. {reasonLabel(c.reason)}{c.day ? `, ${new Date(`${c.day}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}{c.status === 'waived' ? ' (waived)' : ''}</span>
                  <b style={{ color: c.status === 'open' ? '#B42318' : 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums', textDecoration: c.status === 'waived' ? 'line-through' : 'none' }}>-{formatCurrency(c.amount)}</b>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <ChargebackModal isOpen={recording} onClose={() => setRecording(false)} commissionId={commission.id} onSaved={loadCharge} />

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)', marginBottom: 'var(--space-3)' }}>
        <Card>
          <h3 style={{ margin: '0 0 16px 0', color: 'var(--brand-navy)', fontSize: 'var(--text-body)', borderBottom: '1px solid var(--border-color)', paddingBottom: 'var(--space-2)' }}>
            Base Commission
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Writing Agent</span>
              <span style={{ fontWeight: '500' }}>{agent ? dn(agent) : 'Unknown'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Premium Amount</span>
              <span style={{ fontWeight: '500' }}>{formatCurrency(commission.premiumAmount)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Rate</span>
              <span style={{ fontWeight: '500' }}>{commission.needsRateReview ? 'Review Required' : `${commission.commissionRatePercent}%`}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-color)', paddingTop: 'var(--space-2)', marginTop: '4px' }}>
              <span style={{ color: 'var(--brand-navy)', fontWeight: '600' }}>Calculated Payout</span>
              <span style={{ fontWeight: '700', color: 'var(--status-success, #2FA84F)', fontSize: 'var(--text-body)' }}>
                {commission.needsRateReview ? '--' : formatCurrency(commission.commissionAmount)}
              </span>
            </div>
          </div>
        </Card>

        <Card>
          <h3 style={{ margin: '0 0 16px 0', color: 'var(--brand-navy)', fontSize: 'var(--text-body)', borderBottom: '1px solid var(--border-color)', paddingBottom: 'var(--space-2)' }}>
            Policy Context
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Carrier</span>
              <span style={{ fontWeight: '500' }}>{carrier ? carrier.name : 'Unknown'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Policy Number</span>
              <span style={{ fontWeight: '500' }}>{deal?.policyNumber || 'N/A'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Policy Type</span>
              <span style={{ fontWeight: '500' }}>{commission.policyType || 'N/A'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Client Name</span>
              <span style={{ fontWeight: '500' }}>{deal?.title || 'Unknown'}</span>
            </div>
          </div>
        </Card>
      </div>

      <CommissionWaterfall
        premium={commission.premiumAmount}
        needsReview={!!commission.needsRateReview}
        agent={{
          name: agent ? dn(agent) : 'Unknown',
          level: agent?.contractLevel || null,
          percent: commission.commissionRatePercent,
          amount: commission.commissionAmount,
          status: commission.status,
        }}
        overrides={overrides.map(o => ({
          id: o.id,
          name: o.beneficiaryName || o.beneficiaryAgentId,
          level: o.beneficiaryLevel || null,
          percent: o.overridePercent,
          amount: o.overrideAmount,
          status: o.status,
        }))}
      />
    </div>
  );
}
