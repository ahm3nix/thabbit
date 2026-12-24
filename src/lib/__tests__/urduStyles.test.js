/**
 * No hand-set nastaliq.
 *
 * Every Urdu style has to come through `urduText` (or `AppText`, which uses the
 * same numbers), because nastaliq is cut off by any line box shorter than the
 * font's own 2.5 em — and every hand-picked line-height in this app's history
 * was shorter. His Bukhari chapter list, 2026-10-16, had the bowls of ی ں ن
 * sliced flat by a `fontFamily: fonts.urdu, lineHeight: 32` on 15pt text.
 *
 * Plain JS, because the app's tsconfig carries no Node types and this test has
 * to read the source tree.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../../..');
const ALLOWED = new Set(['src/theme.ts', 'src/ui/AppText.tsx']);

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (name === '__tests__' || name === 'node_modules' || name === 'gen') continue;
    const stat = fs.statSync(full);
    if (stat.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

describe('Urdu styles', () => {
  it('go through urduText, never fonts.urdu with a line-height of their own', () => {
    const offenders = [];
    for (const file of [...walk(path.join(ROOT, 'src')), ...walk(path.join(ROOT, 'app'))]) {
      const rel = path.relative(ROOT, file).split(path.sep).join('/');
      if (ALLOWED.has(rel)) continue;
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, i) => {
        // Code, not prose: a comment may name the face.
        const code = line.replace(/\/\/.*$/, '');
        if (/^\s*\*/.test(code)) return;
        if (/fontFamily:\s*fonts\.urdu(Bold)?\b/.test(code)) offenders.push(`${rel}:${i + 1}`);
      });
    }
    expect(offenders).toEqual([]);
  });
});
