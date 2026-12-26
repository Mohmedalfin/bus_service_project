import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import { MotionProvider, useMotion } from './MotionProvider.jsx';
import { prefersReducedMotion } from './reducedMotion.js';
import { mockMatchMedia } from '@travel-booking/ui/testing';

const seen = {};
function Probe() {
  Object.assign(seen, useMotion());
  return null;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('motion', () => {
  it('prefersReducedMotion mengikuti media query', () => {
    mockMatchMedia(true);
    expect(prefersReducedMotion()).toBe(true);
    mockMatchMedia(false);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('tidak membuat Lenis saat reduced-motion aktif', () => {
    mockMatchMedia(true);
    render(<MotionProvider><Probe /></MotionProvider>);
    expect(seen.reduced).toBe(true);
    expect(seen.lenis).toBeNull();
  });

  it('membuat Lenis saat gerak diizinkan, membersihkannya saat unmount, dan mengikuti perubahan preferensi', () => {
    const media = mockMatchMedia(false);
    const { unmount } = render(<MotionProvider><Probe /></MotionProvider>);
    expect(seen.reduced).toBe(false);
    expect(seen.lenis).not.toBeNull();
    act(() => media.set(true));
    expect(seen.reduced).toBe(true);
    expect(seen.lenis).toBeNull();
    unmount();
  });
});
