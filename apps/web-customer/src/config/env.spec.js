import { describe, expect, it } from 'vitest';
import { API_BASE_URL } from './env.js';

describe('env', () => {
  it('memakai dasar API relatif ke Gateway tanpa garis miring penutup', () => {
    expect(API_BASE_URL).toBe('/api/v1');
  });
});
