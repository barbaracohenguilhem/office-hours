import type { StudioRunwayTier, StudioSnapshot } from './studio-contract.ts';

export interface SpendImpact {
  beforeCash: number;
  afterCash: number;
  beforeBurn: number;
  afterBurn: number;
  deltaBurn: number;
  beforeRunway: number;
  afterRunway: number;
  deltaRunway: number;
  tier: StudioRunwayTier;
}

export interface BidCashflowSummary {
  deadlineDays: number;
  currentRunway: number;
  runwayGap: number;
  windowBurn: number;
  cashBeforePayout: number;
  cashIfDelivered: number;
  tier: StudioRunwayTier;
}

export function runwayDays(cash: number, dailyBurn: number): number {
  if (dailyBurn <= 0) return cash < 0 ? 0 : 99;
  return Math.max(0, Math.floor(cash / dailyBurn));
}

/**
 * Two-tier solvency classification:
 * - danger: cash is below one day of dailyBurn, or runway is 1 day or less
 * - caution: runway is 2 to 3 days
 * - ok: runway is 4 or more days
 */
export function runwayAlertTier(cash: number, dailyBurn: number, runway: number): StudioRunwayTier {
  if (cash < 0 || (dailyBurn > 0 && cash < dailyBurn) || runway <= 1) return 'danger';
  if (runway <= 3) return 'caution';
  return 'ok';
}

export function projectSpendImpact(
  cash: number,
  dailyBurn: number,
  upfrontCost: number,
  deltaDailyBurn = 0,
): SpendImpact {
  const afterCash = Math.round(cash - upfrontCost);
  const afterBurn = Math.max(0, Math.round(dailyBurn + deltaDailyBurn));
  const beforeRunway = runwayDays(cash, dailyBurn);
  const afterRunway = runwayDays(afterCash, afterBurn);
  return {
    beforeCash: Math.round(cash),
    afterCash,
    beforeBurn: Math.round(dailyBurn),
    afterBurn,
    deltaBurn: Math.round(deltaDailyBurn),
    beforeRunway,
    afterRunway,
    deltaRunway: afterRunway - beforeRunway,
    tier: runwayAlertTier(afterCash, afterBurn, afterRunway),
  };
}

export function evaluateBidCashflow(
  snap: StudioSnapshot,
  deadlineDays: number,
  fee: number,
): BidCashflowSummary {
  const days = Math.max(1, Math.round(deadlineDays));
  let windowBurn = 0;
  for (let i = 0; i < days; i++) {
    windowBurn += snap.forecast[i]?.burn ?? snap.dailyBurn;
  }
  const cashBeforePayout = Math.round(snap.state.cash - windowBurn);
  const cashIfDelivered = Math.round(cashBeforePayout + fee);
  const runwayGap = snap.runway - days;
  const tier: StudioRunwayTier =
    snap.runway < days || cashBeforePayout < 0
      ? 'danger'
      : snap.runway <= days + 1
        ? 'caution'
        : 'ok';
  return {
    deadlineDays: days,
    currentRunway: snap.runway,
    runwayGap,
    windowBurn: Math.round(windowBurn),
    cashBeforePayout,
    cashIfDelivered,
    tier,
  };
}
