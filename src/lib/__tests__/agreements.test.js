import { describe, it, expect } from 'vitest';
import { agreementsToResign, effectiveDateFor, formatAgreementDate, PRINTED_EFFECTIVE_DATE } from '../agreements.js';

const OLD = '2026-11-02T18:30:00.000Z';   // before the cutoff
const NEW = '2026-12-04T15:00:00.000Z';   // after the cutoff

describe('effectiveDateFor', () => {
  it('keeps the printed date for agreements signed before the cutoff', () => {
    expect(effectiveDateFor({ signed_at: OLD })).toBe(PRINTED_EFFECTIVE_DATE);
  });
  it('uses the signing day for agreements signed from the cutoff', () => {
    expect(effectiveDateFor({ signed_at: NEW }).toISOString()).toBe(NEW);
  });
  it('uses the first signing day once the agent has signed again', () => {
    expect(effectiveDateFor({ signed_at: NEW, effective_date: OLD }).toISOString()).toBe(OLD);
  });
  it('falls back to the printed date when there is no usable date', () => {
    expect(effectiveDateFor({})).toBe(PRINTED_EFFECTIVE_DATE);
    expect(effectiveDateFor({ signed_at: 'not a date' })).toBe(PRINTED_EFFECTIVE_DATE);
  });
});

describe('agreementsToResign', () => {
  it('lists the ICA and AOA signed before the cutoff', () => {
    const agent = { agreement: { ica: { signed_at: OLD }, aoa: { signed_at: OLD }, businessStandards: { signed_at: OLD } } };
    expect(agreementsToResign(agent).map(p => p.doc)).toEqual(['ica', 'aoa']);
    expect(agreementsToResign(agent)[0].firstSignedAt).toBe(OLD);
  });
  it('asks for nothing from agents who signed from the cutoff', () => {
    expect(agreementsToResign({ agreement: { ica: { signed_at: NEW }, aoa: { signed_at: NEW } } })).toEqual([]);
  });
  it('asks for nothing once an agreement has been signed again on the current PDFs', () => {
    const agent = { agreement: { ica: { signed_at: NEW, effective_date: OLD }, aoa: { signed_at: OLD } } };
    expect(agreementsToResign(agent).map(p => p.doc)).toEqual(['aoa']);
  });
  it('asks again when the earlier re-signing was before the current PDFs, keeping the first signing day', () => {
    const agent = { agreement: { ica: { signed_at: '2026-12-03T06:00:00.000Z', effective_date: OLD } } };
    expect(agreementsToResign(agent)).toEqual([{ doc: 'ica', firstSignedAt: OLD }]);
  });
  it('skips owners, unsigned agents and missing profiles', () => {
    expect(agreementsToResign({ is_owner: true, agreement: { ica: { signed_at: OLD } } })).toEqual([]);
    expect(agreementsToResign({ agreement: {} })).toEqual([]);
    expect(agreementsToResign({})).toEqual([]);
    expect(agreementsToResign(null)).toEqual([]);
  });
});

describe('formatAgreementDate', () => {
  it('gives the US Eastern day, not the UTC day', () => {
    expect(formatAgreementDate(new Date('2026-12-04T02:30:00.000Z'))).toBe('December 3, 2026');
    expect(formatAgreementDate(new Date('2026-12-04T15:00:00.000Z'))).toBe('December 4, 2026');
  });
});
