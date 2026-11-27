// SPDX-License-Identifier: GPL-3.0-or-later
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.join(rootDir, 'src');
const distDir = path.join(rootDir, 'dist');

const versions = [
  {
    id: 'mvp',
    outFile: 'color-tendency-lab-mvp.html',
    wrapIife: false
  },
  {
    id: 'v0.4.0',
    outFile: 'color-tendency-lab-v0.4.0.html',
    wrapIife: false
  },
  {
    id: 'v0.4.2',
    outFile: 'color-tendency-lab-v0.4.2.html',
    wrapIife: true
  }
];

const scriptOrder = ['color.js', 'analysis.js', 'canvas.js', 'controls.js'];

fs.mkdirSync(distDir, { recursive: true });

for (const version of versions) {
  const versionDir = path.join(srcDir, version.id);
  const template = fs.readFileSync(path.join(versionDir, 'template.html'), 'utf8');
  const css = fs.readFileSync(path.join(versionDir, 'styles.css'), 'utf8').trim();
  const scripts = scriptOrder
    .map((file) => fs.readFileSync(path.join(versionDir, file), 'utf8').trim())
    .join('\n\n');

  const bundledScript = version.wrapIife ? `(() => {\n${scripts}\n})();` : scripts;

  const html = template
    .replace('{{STYLE}}', () => css)
    .replace('{{SCRIPT}}', () => bundledScript);

  const outPath = path.join(distDir, version.outFile);
  fs.writeFileSync(outPath, html, 'utf8');
  const sizeKb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
  console.log(`Built dist/${version.outFile} (${sizeKb} KB)`);
}
