import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createLiveRegion,
  renderProgressBar,
  updateProgressBar,
  srOnly,
  renderStatusIndicator,
  syncToggleState,
} from '../src/a11y-ui.ts';

class FakeElement {
  tagName: string;
  attributes = new Map<string, string>();
  children: FakeElement[] = [];
  parent: FakeElement | null = null;
  className = '';
  textContent = '';
  style: Record<string, string> = {};
  ownerDocument: { createElement: (tag: string) => FakeElement };

  constructor(tagName: string, ownerDocument?: { createElement: (tag: string) => FakeElement }) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = ownerDocument ?? {
      createElement: (tag: string) => new FakeElement(tag, this.ownerDocument),
    };
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  appendChild(child: FakeElement): FakeElement {
    child.parent = this;
    this.children.push(child);
    return child;
  }

  remove(): void {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter((node) => node !== this);
    this.parent = null;
  }

  get firstElementChild(): FakeElement | null {
    return this.children[0] ?? null;
  }
}

describe('a11y-ui primitives', () => {
  it('createLiveRegion mounts a persistent polite status node and updates/clears/destroys cleanly', async () => {
    const host = new FakeElement('div');
    const live = createLiveRegion(host as unknown as HTMLElement);

    assert.equal(host.children.length, 1);
    const el = live.element as unknown as FakeElement;
    assert.equal(el.getAttribute('role'), 'status');
    assert.equal(el.getAttribute('aria-live'), 'polite');
    assert.equal(el.getAttribute('aria-atomic'), 'true');
    assert.ok(el.className.includes('sr-only'));

    live.announce('Saved changes.');
    assert.equal(el.textContent, 'Saved changes.');

    // Repeated identical announcement clears and re-applies so screen readers re-announce.
    live.announce('Saved changes.');
    assert.equal(el.textContent, '');
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(el.textContent, 'Saved changes.');

    live.clear();
    assert.equal(el.textContent, '');

    live.destroy();
    assert.equal(host.children.length, 0);

    // Calling announce after destroy is a safe no-op.
    live.announce('Should not appear');
    assert.equal(el.textContent, '');
  });

  it('createLiveRegion supports assertive alert mode and visible rendering', () => {
    const host = new FakeElement('div');
    const live = createLiveRegion(host as unknown as HTMLElement, {
      politeness: 'assertive',
      atomic: false,
      visuallyHidden: false,
      className: 'custom-alert',
    });
    const el = live.element as unknown as FakeElement;
    assert.equal(el.getAttribute('role'), 'alert');
    assert.equal(el.getAttribute('aria-live'), 'assertive');
    assert.equal(el.getAttribute('aria-atomic'), 'false');
    assert.ok(!el.className.includes('sr-only'));
    assert.ok(el.className.includes('custom-alert'));
    live.destroy();
  });

  it('renderProgressBar emits semantic ARIA attributes, clamps values, and escapes labels', () => {
    const html = renderProgressBar({
      label: 'Energy & "Focus"',
      value: 140,
      className: 'need-track',
      id: 'track-energy',
      fillId: 'bar-energy',
      valueText: '100%',
    });
    assert.ok(html.includes('role="progressbar"'));
    assert.ok(html.includes('aria-label="Energy &amp; &quot;Focus&quot;"'));
    assert.ok(html.includes('aria-valuemin="0"'));
    assert.ok(html.includes('aria-valuemax="100"'));
    assert.ok(html.includes('aria-valuenow="100"'));
    assert.ok(html.includes('aria-valuetext="100%"'));
    assert.ok(html.includes('<i id="bar-energy" style="width:100%"></i>'));

    const lowHtml = renderProgressBar({ label: 'Workload', value: -15 });
    assert.ok(lowHtml.includes('aria-valuenow="0"'));
    assert.ok(lowHtml.includes('style="width:0%"'));
  });

  it('updateProgressBar updates aria-valuenow, aria-valuetext, and fill width', () => {
    const track = new FakeElement('div');
    const fill = new FakeElement('i');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '100');
    track.appendChild(fill);

    updateProgressBar(track as unknown as HTMLElement, 72.6, { valueText: '73%' });
    assert.equal(track.getAttribute('aria-valuenow'), '73');
    assert.equal(track.getAttribute('aria-valuetext'), '73%');
    assert.equal(fill.style.width, '73%');

    updateProgressBar(track as unknown as HTMLElement, 200);
    assert.equal(track.getAttribute('aria-valuenow'), '100');
    assert.equal(fill.style.width, '100%');
  });

  it('srOnly and renderStatusIndicator produce escaped visually-hidden spans without prohibited aria-label', () => {
    assert.equal(srOnly('Cash <$100>'), '<span class="sr-only">Cash &lt;$100&gt;</span>');
    const indicator = renderStatusIndicator({
      label: 'Income',
      className: 'stp-log-dot income',
    });
    assert.equal(
      indicator,
      '<span class="stp-log-dot income"><span class="sr-only">Income</span></span>',
    );
    assert.ok(!indicator.includes('aria-label'));
  });

  it('syncToggleState updates aria-pressed and optional aria-label', () => {
    const button = new FakeElement('button');
    syncToggleState(button as unknown as Element, true, {
      onLabel: 'Mute sound',
      offLabel: 'Unmute sound',
    });
    assert.equal(button.getAttribute('aria-pressed'), 'true');
    assert.equal(button.getAttribute('aria-label'), 'Mute sound');

    syncToggleState(button as unknown as Element, false, {
      onLabel: 'Mute sound',
      offLabel: 'Unmute sound',
    });
    assert.equal(button.getAttribute('aria-pressed'), 'false');
    assert.equal(button.getAttribute('aria-label'), 'Unmute sound');

    syncToggleState(button as unknown as Element, true);
    assert.equal(button.getAttribute('aria-pressed'), 'true');
    assert.equal(button.getAttribute('aria-label'), 'Unmute sound');
  });
});
