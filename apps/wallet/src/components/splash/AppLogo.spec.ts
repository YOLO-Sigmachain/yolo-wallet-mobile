import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import fs from 'fs';
import { describe, expect, it } from 'vitest';

import AppLogo from './AppLogo';

describe('app logo', () => {
  /**
   * @target The logo is the YOLO picture shipped in the public folder
   * @expect an image with the app's name as its text, the caller's style, and
   * a source that exists in the public folder
   */
  it('shows the YOLO logo from the public folder', () => {
    const html = renderToStaticMarkup(
      createElement(AppLogo, { style: { width: 64 } }),
    );
    expect(html).toContain('alt="Yolo Mobile Wallet"');
    expect(html).toContain('style="width:64px"');
    const src = html.match(/src="([^"]+)"/)?.[1];
    expect(src).toBe('/yolo-logo.png');
    expect(
      fs.existsSync(new URL(`../../../public${src}`, import.meta.url)),
    ).toBe(true);
  });
});
