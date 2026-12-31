/** The daily copy into the user's folder: naming, pruning, and what it leaves alone. */

const mockStore = new Map<string, string>();
jest.mock('../settings', () => ({
  getAllSettings: async () => new Map(mockStore),
  putSetting: async (k: string, v: string) => void mockStore.set(k, v),
}));
jest.mock('../backup', () => ({
  buildBackup: async () => ({ kind: 'test', tables: { reviews: [], lineDays: [], slips: [], hadithReads: [] } }),
  isPickerCancelled: () => false,
}));

type MockEntry = { name: string; text?: string };
const mockFolder: MockEntry[] = [];
const mockState = { broken: false, full: false };
jest.mock('expo-file-system', () => {
  class File {
    entry: MockEntry;
    constructor(e: MockEntry) {
      this.entry = e;
    }
    get name() {
      return this.entry.name;
    }
    write(t: string) {
      if (mockState.full) throw new Error('no space left');
      this.entry.text = t;
    }
    delete() {
      mockFolder.splice(mockFolder.indexOf(this.entry), 1);
    }
  }
  class Directory {
    uri: string;
    constructor(u: string) {
      this.uri = u;
    }
    list() {
      if (mockState.broken) throw new Error('permission revoked');
      return mockFolder.map((e) => new File(e));
    }
    createFile(name: string) {
      const e: MockEntry = { name };
      mockFolder.push(e);
      return new File(e);
    }
  }
  return { File, Directory };
});

import { dayOfFolderFile, FOLDER_KEEP, folderFileName, folderFilesToPrune, runFolderBackup } from '../folderBackup';

beforeEach(() => {
  mockStore.clear();
  mockFolder.length = 0;
  mockState.broken = false;
  mockState.full = false;
});

it('names a day, and knows its own files from anything else', () => {
  expect(folderFileName('2026-11-23')).toBe('thabbit-daily-2026-11-23.taahud');
  expect(dayOfFolderFile('thabbit-daily-2026-11-23.taahud')).toBe('2026-11-23');
  expect(dayOfFolderFile('thabbit-daily-2026-11-23 (1).taahud')).toBe('2026-11-23');
  expect(dayOfFolderFile('backup-2026-11-23.taahud')).toBeNull();
  expect(dayOfFolderFile('holiday.jpg')).toBeNull();
});

it('prunes only its own oldest files past the limit', () => {
  const names = ['photo.jpg', 'thabbit-daily-2026-11-01.taahud', 'thabbit-daily-2026-11-03.taahud', 'thabbit-daily-2026-11-02.taahud'];
  expect(folderFilesToPrune(names, 2)).toEqual(['thabbit-daily-2026-11-01.taahud']);
  expect(folderFilesToPrune(names, 5)).toEqual([]);
});

it('does nothing without a folder', async () => {
  expect(await runFolderBackup('2026-11-23')).toBe('none');
});

it('writes once a day, keeps the newest, and leaves the user\'s files alone', async () => {
  mockStore.set('backup_folder_uri', 'content://tree/x');
  mockFolder.push({ name: 'notes.txt' });
  for (let d = 1; d <= FOLDER_KEEP + 3; d++) mockFolder.push({ name: `thabbit-daily-2026-10-${String(d).padStart(2, '0')}.taahud` });
  expect(await runFolderBackup('2026-11-23')).toBe('written');
  expect(await runFolderBackup('2026-11-23')).toBe('already');
  const ours = mockFolder.filter((e) => dayOfFolderFile(e.name));
  expect(ours).toHaveLength(FOLDER_KEEP);
  expect(ours.filter((e) => e.name.includes('2026-11-23'))).toHaveLength(1);
  expect(mockFolder.some((e) => e.name === 'notes.txt')).toBe(true);
  expect(mockStore.get('backup_folder_last')).toBe('2026-11-23');
});

it('records a failure instead of throwing', async () => {
  mockStore.set('backup_folder_uri', 'content://tree/x');
  mockState.broken = true;
  expect(await runFolderBackup('2026-11-23')).toBe('failed');
  expect(mockStore.get('backup_folder_last')).toBe('failed:2026-11-23');
});

it('leaves no half-written file behind to pass for the day\'s copy', async () => {
  mockStore.set('backup_folder_uri', 'content://tree/x');
  mockState.full = true;
  expect(await runFolderBackup('2026-11-23')).toBe('failed');
  expect(mockFolder).toEqual([]);
  mockState.full = false;
  expect(await runFolderBackup('2026-11-23')).toBe('written');
  expect(mockFolder.map((e) => Boolean(e.text))).toEqual([true]);
});

it('writes one file when asked twice at once', async () => {
  mockStore.set('backup_folder_uri', 'content://tree/x');
  await Promise.all([runFolderBackup('2026-11-23'), runFolderBackup('2026-11-23')]);
  expect(mockFolder).toHaveLength(1);
});
