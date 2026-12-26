import { describe, expect, it } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { useRef } from 'react';
import { useStaggerIn } from './useStaggerIn.js';
import { mockMatchMedia } from '@travel-booking/ui/testing';

function List() {
  const ref = useRef(null);
  useStaggerIn(ref, 'k');
  return <ul ref={ref}><li>satu</li><li>dua</li></ul>;
}

describe('useStaggerIn', () => {
  it('tidak menyentuh elemen saat reduced-motion aktif', () => {
    mockMatchMedia(true);
    const { container } = render(<List />);
    for (const li of container.querySelectorAll('li')) {
      expect(li.getAttribute('style')).toBeNull();
    }
  });

  it('menganimasikan saat gerak diizinkan dan membersihkan style saat unmount', async () => {
    mockMatchMedia(false);
    const { container, unmount } = render(<List />);
    const items = [...container.querySelectorAll('li')];
    // GSAP merender fromTo secara lazy pada tick berikutnya, jadi tunggu animasi dimulai.
    await waitFor(() => expect(items[0].style.opacity).not.toBe(''));
    unmount();
    for (const li of items) {
      expect(li.style.opacity).toBe('');
    }
  });
});
