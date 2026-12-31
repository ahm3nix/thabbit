const { readdirSync, readFileSync } = require('fs');
const { join } = require('path');
const ts = require('typescript');

/**
 * No save may start another save inside itself. `transaction()` runs one at a
 * time, so an inner one would wait for the outer, which is waiting for it, and
 * the app would never save again. Read off the source, because nothing at run
 * time can tell an inner save from an unrelated one that merely overlaps.
 */
const DB = join(__dirname, '..');

function findNested(sources) {
  const uses = new Map();
  const saves = [];
  const names = (n) => {
    const out = new Set();
    const visit = (x) => {
      if (ts.isIdentifier(x)) out.add(x.text);
      ts.forEachChild(x, visit);
    };
    visit(n);
    return out;
  };
  for (const [file, text] of Object.entries(sources)) {
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const visit = (n) => {
      if (ts.isFunctionDeclaration(n) && n.name && n.body) uses.set(n.name.text, names(n.body));
      if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer && ts.isArrowFunction(n.initializer)) {
        uses.set(n.name.text, names(n.initializer));
      }
      if (ts.isCallExpression(n) && n.expression.getText() === 'transaction') {
        saves.push({ at: `${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`, names: names(n.arguments[0]) });
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  uses.delete('transaction');
  const reaches = (name, seen) => {
    if (name === 'transaction') return true;
    if (seen.has(name)) return false;
    seen.add(name);
    return [...(uses.get(name) ?? [])].some((n) => reaches(n, seen));
  };
  const nested = saves.flatMap((s) => [...s.names].filter((n) => reaches(n, new Set())).map((n) => `${s.at} → ${n}`));
  return { saves: saves.length, nested };
}

describe('saves inside saves', () => {
  it('there are none in src/db', () => {
    const files = readdirSync(DB).filter((f) => f.endsWith('.ts') && f !== 'client.ts');
    const found = findNested(Object.fromEntries(files.map((f) => [f, readFileSync(join(DB, f), 'utf8')])));
    expect(found.saves).toBeGreaterThan(20);
    expect(found.nested).toEqual([]);
  });

  it('would notice one, even through another function', () => {
    const { nested } = findNested({
      'a.ts': `
        async function inner() { await transaction(async () => {}); }
        const middle = async () => inner();
        export const outer = () => transaction(async () => { await middle(); });`,
    });
    expect(nested).toEqual(['a.ts:4 → middle']);
  });
});
