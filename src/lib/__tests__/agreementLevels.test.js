import { describe, it, expect } from 'vitest';
import { AGENT_LEVELS } from '../constants';
import { AGREEMENT_LEVELS, agreementLevelFor, assignedLevelText } from '../agreementLevels';

describe('agreement levels', () => {
  it('matches Exhibit A of the AOA', () => {
    expect(AGREEMENT_LEVELS.map(l => `${l.level} ${l.title} $${l.fee}`)).toEqual([
      '0 Unlicensed Associate $10',
      '1 Financial Associate $20',
      '2 Senior Financial Associate $25',
      '3 Financial Director $30',
      '4 Financial Director II $35',
      '5 Financial Director III $35',
      '6 Senior Financial Director $40',
    ]);
  });

  it('maps every back-office level to a row of Exhibit A, with the same fee', () => {
    for (const level of AGENT_LEVELS) {
      const row = agreementLevelFor(level.level);
      expect(row, `back-office level ${level.level} (${level.title})`).toBeTruthy();
      expect(row.title).toBe(level.title);
      expect(row.fee).toBe(level.price);
    }
  });

  it('prints the agreement number, not the back-office number', () => {
    // The defect this guards against: a Senior Financial Director signing a page that says
    // "Level 5", which Exhibit A of the same document calls Financial Director III.
    expect(assignedLevelText(5)).toBe('Level 6+ - Senior Financial Director');
    expect(assignedLevelText(4)).toBe('Level 3 - Financial Director');
    expect(assignedLevelText(3)).toBe('Level 2 - Senior Financial Associate');
    expect(assignedLevelText(2)).toBe('Level 1 - Financial Associate');
    expect(assignedLevelText(1)).toBe('Level 0 - Unlicensed Associate');
  });

  it('accepts a title as well as a number, and strings from old records', () => {
    expect(assignedLevelText('Senior Financial Director')).toBe('Level 6+ - Senior Financial Director');
    expect(assignedLevelText('5')).toBe('Level 6+ - Senior Financial Director');
  });

  it('never invents a level', () => {
    expect(assignedLevelText('')).toBe('');
    expect(assignedLevelText(null)).toBe('');
    expect(assignedLevelText(undefined)).toBe('');
    expect(agreementLevelFor('Chief Wizard')).toBeNull();
    expect(assignedLevelText('Chief Wizard')).toBe('Level Chief Wizard');
  });
});
