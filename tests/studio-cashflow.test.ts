import test from 'node:test';
import assert from 'node:assert/strict';
import { StudioEngine } from '../src/studio-engine.ts';
import { runwayAlertTier, projectSpendImpact, evaluateBidCashflow } from '../src/studio-finance.ts';

test('getSnapshot returns a deterministic 5-day forecast matching dailyBurn and server upkeep', () => {
  const e = new StudioEngine();
  const snap0 = e.getSnapshot();
  assert.equal(snap0.forecast.length, 5);
  assert.equal(snap0.forecast[0].day, 1);
  assert.equal(snap0.forecast[4].day, 5);
  assert.equal(snap0.forecast[0].burn, snap0.dailyBurn);
  assert.equal(snap0.forecast[0].wages, 0);
  assert.equal(snap0.forecast[0].rent, 85);
  assert.equal(snap0.forecast[0].debtInstallment, 0);
  assert.equal(snap0.forecast[0].closingCash, 1400 - 85);

  // Starter project ($650) is due at Day 3 (deadline = 3 * 480)
  assert.equal(snap0.forecast[0].scheduledInflows, 0);
  assert.equal(snap0.forecast[1].scheduledInflows, 0);
  assert.equal(snap0.forecast[2].day, 3);
  assert.equal(snap0.forecast[2].scheduledInflows, 650);
  assert.equal(snap0.forecast[2].milestones.length, 1);
  assert.equal(snap0.forecast[2].milestones[0].client, 'Common Ground Café');
  // Burn-only closingCash must never include conditional contract inflows
  assert.equal(snap0.forecast[2].closingCash, 1400 - 85 * 3);
  assert.equal(snap0.forecast[2].expectedCash, 1400 - 85 * 3 + 650);

  // Place a build server (+$8/day rent) and hire Maya (+$105/day wages)
  assert.equal(e.act({ type: 'place', kind: 'server', col: 0, row: 0, rotation: 0 }).ok, true);
  assert.equal(e.act({ type: 'hire', id: 'maya' }).ok, true);
  const snap1 = e.getSnapshot();
  assert.equal(snap1.dailyBurn, 85 + 8 + 105);
  assert.equal(snap1.forecast[0].burn, snap1.dailyBurn);
  assert.equal(snap1.forecast[0].rent, 93);
  assert.equal(snap1.forecast[0].wages, 105);
});

test('5-day forecast tapers debt installments when remaining debt falls below $80', () => {
  const e = new StudioEngine();
  e.state.cash = 500;
  e.state.debt = 200;
  e.state.debtUsed = true;

  const snap = e.getSnapshot();
  assert.equal(snap.dailyBurn, 85 + 80);
  assert.deepEqual(
    snap.forecast.map(d => d.debtInstallment),
    [80, 80, 40, 0, 0],
  );
  assert.deepEqual(
    snap.forecast.map(d => d.burn),
    [165, 165, 125, 85, 85],
  );
  assert.deepEqual(
    snap.forecast.map(d => d.closingCash),
    [335, 170, 45, -40, -125],
  );
});

test('5-day forecast uses unpaid balance for flagship commissions and advances startDay during review', () => {
  const e = new StudioEngine();
  e.state.delivered = 2;
  e.state.reputation = 95;
  assert.equal(e.act({ type: 'place', kind: 'meeting', col: 2, row: 3, rotation: 0 }).ok, true);
  const flagship = e.state.briefs.find(b => b.flagship)!;
  assert.equal(e.act({ type: 'bid', briefId: flagship.id, scope: 'full', approach: 'balanced' }).ok, true);
  const proj = e.state.projects.find(p => p.brief.flagship)!;
  proj.production!.paid = 480; // Simulate first milestone already paid
  const unpaid = proj.fee - 480;

  const snap = e.getSnapshot();
  const dueDay = Math.ceil(proj.deadline / 480);
  const forecastDay = snap.forecast.find(d => d.day === dueDay)!;
  assert.ok(forecastDay);
  assert.equal(forecastDay.milestones.find(m => m.projectId === proj.id)?.unpaidFee, unpaid);

  // Advance to evening review: day 1 bills are already settled, so forecast starts at day 2
  e.tick(480 - e.state.minute);
  assert.equal(e.state.phase, 'review');
  const reviewSnap = e.getSnapshot();
  assert.equal(reviewSnap.forecast[0].day, 2);
  assert.equal(reviewSnap.forecast[4].day, 6);
});

test('runwayAlertTier enforces two-tier caution (2-3d) and danger (<=1d or cash < dailyBurn)', () => {
  assert.equal(runwayAlertTier(400, 100, 4), 'ok');
  assert.equal(runwayAlertTier(350, 100, 3), 'caution');
  assert.equal(runwayAlertTier(200, 100, 2), 'caution');
  assert.equal(runwayAlertTier(150, 100, 1), 'danger');
  assert.equal(runwayAlertTier(99, 100, 0), 'danger');
  assert.equal(runwayAlertTier(-20, 100, 0), 'danger');
  // Even if runway were passed inconsistently, cash < dailyBurn is always danger
  assert.equal(runwayAlertTier(50, 100, 2), 'danger');
});

test('projectSpendImpact computes pre-spend cash, burn, runway delta, and tier accurately', () => {
  // Hiring Maya ($160 fee, +$105/day) from $1,400 cash and $85/day burn (16d runway)
  const hire = projectSpendImpact(1400, 85, 160, 105);
  assert.equal(hire.afterCash, 1240);
  assert.equal(hire.afterBurn, 190);
  assert.equal(hire.beforeRunway, 16);
  assert.equal(hire.afterRunway, Math.floor(1240 / 190)); // 6
  assert.equal(hire.deltaRunway, 6 - 16);
  assert.equal(hire.tier, 'ok');

  // Buying a server ($460, +$8/day) when cash is tight ($700, $190/day -> 3d runway)
  const server = projectSpendImpact(700, 190, 460, 8);
  assert.equal(server.afterCash, 240);
  assert.equal(server.afterBurn, 198);
  assert.equal(server.beforeRunway, 3);
  assert.equal(server.afterRunway, 1);
  assert.equal(server.deltaRunway, -2);
  assert.equal(server.tier, 'danger');

  // Repaying $240 loan reduces daily burn by $80/day
  const repay = projectSpendImpact(600, 165, 240, -80);
  assert.equal(repay.afterCash, 360);
  assert.equal(repay.afterBurn, 85);
  assert.equal(repay.beforeRunway, 3);
  assert.equal(repay.afterRunway, 4);
  assert.equal(repay.deltaRunway, 1);
  assert.equal(repay.tier, 'ok');
});

test('evaluateBidCashflow compares deadlineDays against current runway', () => {
  const e = new StudioEngine();
  e.state.cash = 250; // $85/day burn -> 2d runway
  const snap = e.getSnapshot();
  assert.equal(snap.runway, 2);

  const tightBid = evaluateBidCashflow(snap, 3, 900);
  assert.equal(tightBid.tier, 'danger');
  assert.equal(tightBid.windowBurn, 255);
  assert.equal(tightBid.cashBeforePayout, -5);
  assert.equal(tightBid.cashIfDelivered, 895);

  e.state.cash = 350; // 4d runway vs 3d deadline -> caution (within 1 day)
  const cautionBid = evaluateBidCashflow(e.getSnapshot(), 3, 900);
  assert.equal(cautionBid.tier, 'caution');

  e.state.cash = 600; // 7d runway vs 3d deadline -> ok
  const safeBid = evaluateBidCashflow(e.getSnapshot(), 3, 900);
  assert.equal(safeBid.tier, 'ok');
});

test('forecast does not mutate StudioData or alter save schema', () => {
  const e = new StudioEngine();
  const beforeSave = e.save();
  const snap = e.getSnapshot();
  assert.equal(snap.forecast.length, 5);
  assert.equal(e.save(), beforeSave);
  assert.equal('forecast' in JSON.parse(e.save()), false);
});
