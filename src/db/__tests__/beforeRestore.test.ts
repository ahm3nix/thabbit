/** The copy made just before a restore: that it is made, whole or not at all, and which are kept. */

const mockFiles = new Map<string, string>();
const mockState = { broken: false };

jest.mock('../backup', () => ({
  buildBackup: async () => ({ kind: 'test', tables: { reviews: [], lineDays: [], slips: [], hadithReads: [] } }),
}));
jest.mock('expo-file-system', () => {
  class File {
    name: string;
    constructor(...parts: unknown[]) {
      this.name = String(parts[parts.length - 1]);
    }
    get exists() {
      return mockFiles.has(this.name);
    }
    get size() {
      return mockFiles.get(this.name)?.length ?? 0;
    }
    create() {
      mockFiles.set(this.name, '');
    }
    write(text: string) {
      if (mockState.broken) throw new Error('no space left');
      mockFiles.set(this.name, text);
    }
    delete() {
      mockFiles.delete(this.name);
    }
  }
  class Directory {
    exists = true;
    create() {}
    list() {
      return [...mockFiles.keys()].map((n) => new File(n));
    }
  }
  return { File, Directory, Paths: { document: 'doc' } };
});

import { KEEP_BEFORE_RESTORE, listBeforeRestore, listSnapshots, prune, saveBeforeRestore } from '../autoBackup';

const at = (s: number) => new Date(2026, 11, 31, 14, 25, s);

beforeEach(() => {
  mockFiles.clear();
  mockState.broken = false;
});

it('writes a whole copy, listed apart from the daily ones', async () => {
  expect(await saveBeforeRestore(at(30))).toBe(true);
  expect(listBeforeRestore()).toEqual([
    { name: 'taahud-before-restore-2026-12-31-142530.taahud', day: '2026-12-31', size: expect.any(Number), beforeRestore: true },
  ]);
  expect(JSON.parse([...mockFiles.values()][0]).kind).toBe('test');
  expect(listSnapshots()).toEqual([]);
});

it('keeps the newest few, and touches no other file', async () => {
  mockFiles.set('taahud-auto-2026-12-31.taahud', 'daily');
  for (let s = 1; s <= KEEP_BEFORE_RESTORE + 2; s++) await saveBeforeRestore(at(s));
  expect(listBeforeRestore().map((c) => c.name.slice(-9, -7))).toEqual(['05', '04', '03']);
  prune();
  expect(mockFiles.get('taahud-auto-2026-12-31.taahud')).toBe('daily');
  expect(listBeforeRestore()).toHaveLength(KEEP_BEFORE_RESTORE);
});

it('says so when it cannot, and leaves no half copy behind', async () => {
  mockState.broken = true;
  expect(await saveBeforeRestore(at(1))).toBe(false);
  expect(mockFiles.size).toBe(0);
});
