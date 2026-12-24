import {
  addFolder,
  favKey,
  favouritesFrom,
  MAX_FOLDERS,
  parseFolders,
  serializeFolders,
} from '../favourites';

describe('favourites', () => {
  it('round-trips folders and drops junk', () => {
    const f = [{ id: 1, name: 'Sabr' }, { id: 3, name: "Du'as" }];
    expect(parseFolders(serializeFolders(f))).toEqual(f);
    expect(parseFolders('nope')).toEqual([]);
    expect(parseFolders('[[0,"x"],[2,""],[2,"ok"],[2,"dup"]]')).toEqual([{ id: 2, name: 'ok' }]);
  });

  it('adds a folder with a fresh id, refusing blanks and duplicates', () => {
    const one = addFolder([], ' Sabr ');
    expect(one).toEqual({ folders: [{ id: 1, name: 'Sabr' }], id: 1 });
    expect(addFolder(one!.folders, 'sabr')).toBeNull();
    expect(addFolder(one!.folders, '   ')).toBeNull();
    const full = Array.from({ length: MAX_FOLDERS }, (_, i) => ({ id: i + 1, name: `f${i}` }));
    expect(addFolder(full, 'more')).toBeNull();
  });

  it('reads favourites out of the settings map in mushaf order', () => {
    const m = new Map([
      [favKey({ surah: 2, ayah: 255 }), '1,2'],
      [favKey({ surah: 1, ayah: 5 }), ''],
      ['fav_folders', '[]'],
      ['feature_dua', 'on'],
    ]);
    expect(favouritesFrom(m)).toEqual([
      { ref: { surah: 1, ayah: 5 }, folders: [] },
      { ref: { surah: 2, ayah: 255 }, folders: [1, 2] },
    ]);
  });

  it('keeps every folder list inside a backup row', () => {
    const full = Array.from({ length: MAX_FOLDERS }, (_, i) => ({ id: i + 100, name: 'ش'.repeat(30) }));
    expect(serializeFolders(full).length).toBeLessThanOrEqual(1000);
  });
});
