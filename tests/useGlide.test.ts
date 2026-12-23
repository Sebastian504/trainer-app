import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GLIDE_MS, useGlide } from '../src/ui/useGlide';

describe('gliding between positions', () => {
  const box = document.createElement('div');
  let shown = 0;
  function Probe({ d, on }: { d: number; on: boolean }) {
    shown = useGlide(d, on);
    return null;
  }
  const show = (d: number, on = true) => act(() => render(h(Probe, { d, on }), box));
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    act(() => render(null, box));
    vi.useRealTimers();
  });

  it('moves evenly to the next position', () => {
    show(100);
    show(110);
    expect(shown).toBe(100);
    wait(GLIDE_MS / 2);
    expect(shown).toBeCloseTo(105, 0);
    wait(GLIDE_MS / 2);
    expect(shown).toBe(110);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('goes on from where it is when the next position arrives early', () => {
    show(100);
    show(110);
    wait(GLIDE_MS / 2);
    const before = shown;
    show(120);
    expect(shown).toBe(before);
    wait(GLIDE_MS);
    expect(shown).toBe(120);
  });

  it('jumps over a skip, backwards, and when off', () => {
    show(100);
    show(900);
    expect(shown).toBe(900);
    show(0);
    expect(shown).toBe(0);
    show(10, false);
    expect(shown).toBe(10);
  });
});
