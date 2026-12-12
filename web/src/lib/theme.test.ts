import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setTheme, themeColors } from './theme';

describe('setTheme', () => {
  let meta: HTMLMetaElement;

  beforeEach(() => {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = themeColors.dark;
    document.head.append(meta);
  });

  afterEach(() => {
    meta.remove();
    document.documentElement.classList.remove('dark');
  });

  it('keeps the mobile browser bar in step with the theme', () => {
    setTheme('light');
    expect(document.documentElement).not.toHaveClass('dark');
    expect(meta.content).toBe(themeColors.light);

    setTheme('dark');
    expect(document.documentElement).toHaveClass('dark');
    expect(meta.content).toBe(themeColors.dark);
  });
});
