import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  advanceStudioOnboarding,
  restoreStudioOnboarding,
  studioOnboardingActive,
  STUDIO_ONBOARDING_COPY,
  STUDIO_ONBOARDING_STEPS,
  type StudioOnboarding,
} from '../src/studio-onboarding.ts';
import { StudioEngine } from '../src/studio-engine.ts';

test('onboarding progresses sequentially from layout through bid, staff, and finances to complete', () => {
  const guide: StudioOnboarding = { step: 'layout' };
  assert.equal(studioOnboardingActive(guide), true);
  assert.equal(advanceStudioOnboarding(guide, 'bid'), false);
  assert.equal(advanceStudioOnboarding(guide, 'staff'), false);
  assert.equal(advanceStudioOnboarding(guide, 'finances'), false);

  for (const [event, expected] of [
    ['layout', 'bid'],
    ['bid', 'staff'],
    ['staff', 'finances'],
    ['finances', 'complete'],
  ] as const) {
    assert.equal(advanceStudioOnboarding(guide, event), true);
    assert.equal(guide.step, expected);
    assert.equal(advanceStudioOnboarding(guide, event), false);
  }

  assert.equal(studioOnboardingActive(guide), false);
  assert.equal(advanceStudioOnboarding(guide, 'skip'), false);
});

test('skip works from every active step and is final', () => {
  for (const step of ['layout', 'bid', 'staff', 'finances'] as const) {
    const guide: StudioOnboarding = { step };
    assert.equal(studioOnboardingActive(guide), true);
    assert.equal(advanceStudioOnboarding(guide, 'skip'), true);
    assert.equal(guide.step, 'skipped');
    assert.equal(studioOnboardingActive(guide), false);
    assert.equal(advanceStudioOnboarding(guide, step), false);
    assert.equal(advanceStudioOnboarding(guide, 'skip'), false);
  }
});

test('fresh studio starts at layout onboarding without altering economy or goals', () => {
  const engine = new StudioEngine(undefined, 'Northlight Studio');
  const snap = engine.getSnapshot();
  assert.deepEqual(engine.state.onboarding, { step: 'layout' });
  assert.equal(studioOnboardingActive(engine.state.onboarding), true);
  assert.equal(engine.state.cash, 1400);
  assert.equal(engine.state.projects[0]?.id, 'starter-project');
  assert.deepEqual(snap.goal, { revenue: 8000, reputation: 65, delivered: 8 });
  assert.equal(STUDIO_ONBOARDING_STEPS.length, 4);
  assert.equal(STUDIO_ONBOARDING_COPY.layout.number, 1);
  assert.equal(STUDIO_ONBOARDING_COPY.finances.number, 4);
});

test('legacy saves without onboarding and malformed onboarding payloads restore as already onboarded', () => {
  for (const value of [undefined, null, {}, [], { step: 'unknown' }, { step: 42 }]) {
    assert.equal(restoreStudioOnboarding(value), undefined);
  }

  const engine = new StudioEngine();
  const legacyRaw = JSON.parse(engine.save());
  delete legacyRaw.onboarding;
  const restored = new StudioEngine(legacyRaw);
  assert.equal(restored.state.onboarding, undefined);
  assert.equal(studioOnboardingActive(restored.state.onboarding), false);
  assert.equal(restored.state.cash, 1400);
  assert.equal(restored.state.projects[0]?.id, 'starter-project');
});

test('all Day 1 onboarding checkpoints survive save/reload, while Day 2 clears onboarding', () => {
  for (const step of ['layout', 'bid', 'staff', 'finances', 'complete', 'skipped'] as const) {
    const engine = new StudioEngine();
    engine.state.onboarding = { step };
    const restored = new StudioEngine(JSON.parse(engine.save()));
    assert.deepEqual(restored.state.onboarding, { step });
  }

  const dayTwo = new StudioEngine();
  dayTwo.state.day = 2;
  dayTwo.state.onboarding = { step: 'layout' };
  const restoredDayTwo = new StudioEngine(JSON.parse(dayTwo.save()));
  assert.equal(restoredDayTwo.state.onboarding, undefined);
  assert.equal(studioOnboardingActive(restoredDayTwo.state.onboarding), false);
});

test('real Day 1 studio actions align with onboarding progression and persist across reloads', () => {
  const engine = new StudioEngine();
  assert.equal(engine.state.onboarding?.step, 'layout');

  // Step 1: layout
  assert.equal(advanceStudioOnboarding(engine.state.onboarding, 'layout'), true);
  assert.equal(engine.state.onboarding?.step, 'bid');

  // Step 2: winning bid on a Day 1 brief
  const brief = engine.state.briefs[0];
  const preview = engine.previewBid(brief.id, 'full', 'balanced');
  assert.ok(preview && preview.wins);
  assert.equal(engine.act({ type: 'bid', briefId: brief.id, scope: 'full', approach: 'balanced' }).ok, true);
  assert.equal(advanceStudioOnboarding(engine.state.onboarding, 'bid'), true);
  assert.equal(engine.state.onboarding?.step, 'staff');

  // Step 3: hire and assign staff
  assert.equal(engine.act({ type: 'hire', id: 'maya' }).ok, true);
  assert.equal(advanceStudioOnboarding(engine.state.onboarding, 'staff'), true);
  assert.equal(engine.state.onboarding?.step, 'finances');

  const midSave = new StudioEngine(engine.save());
  assert.equal(midSave.state.onboarding?.step, 'finances');

  // Step 4: inspect finances -> complete
  assert.equal(advanceStudioOnboarding(midSave.state.onboarding, 'finances'), true);
  assert.equal(midSave.state.onboarding?.step, 'complete');
  assert.equal(studioOnboardingActive(midSave.state.onboarding), false);

  const doneSave = new StudioEngine(midSave.save());
  assert.equal(doneSave.state.onboarding?.step, 'complete');
  assert.equal(studioOnboardingActive(doneSave.state.onboarding), false);
});
