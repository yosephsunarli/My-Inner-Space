// Renders public/icon.svg to the PNG sizes the web manifest needs.
import { launch, openPage } from './cdp.mjs';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const svg = fs.readFileSync(path.join(root, 'public/icon.svg'), 'utf8');
const b = await launch();
try {
  for (const size of [192, 512]) {
    const html = `<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`;
    const p = await openPage(b, 'icon', 'data:text/html;base64,' + Buffer.from(html).toString('base64'), { width: size, height: size, deviceScaleFactor: 1, mobile: false }, { ready: 'return document.readyState === "complete"' });
    await p.s('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    const r = await p.s('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size, height: size, scale: 1 } });
    fs.writeFileSync(path.join(root, `public/icon-${size}.png`), Buffer.from(r.data, 'base64'));
    console.log('wrote icon-' + size + '.png');
  }
} finally {
  b.close();
}
