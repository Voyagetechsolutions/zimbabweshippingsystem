import { describe, expect, it } from 'vitest';
import { canRenderNativeMap } from './nativeMapAvailability';

describe('native map availability', () => {
  it('does not mount Android maps in binaries without manifest configuration', () => {
    for (const configured of [undefined, null, false, 'true']) {
      expect(canRenderNativeMap('android', configured, false)).toBe(false);
    }
  });
  it('allows configured Android binaries and Expo Go', () => {
    expect(canRenderNativeMap('android', true, false)).toBe(true);
    expect(canRenderNativeMap('android', undefined, true)).toBe(true);
  });
  it('keeps the default Apple Maps available on iOS', () => {
    expect(canRenderNativeMap('ios', undefined, false)).toBe(true);
  });
});
