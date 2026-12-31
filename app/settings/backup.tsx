import * as DocumentPicker from 'expo-document-picker';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/ui/AppText';
import { KEEP, listBeforeRestore, listSnapshots, readSnapshot, saveBeforeRestore, type Snapshot } from '@/db/autoBackup';
import { exportBackup, importBackup, readBackupFile, saveBackupToFolder } from '@/db/backup';
import {
  BACKUP_FOLDER_LAST_KEY,
  BACKUP_FOLDER_NAME_KEY,
  BACKUP_FOLDER_URI_KEY,
  chooseBackupFolder,
  FOLDER_KEEP,
  forgetBackupFolder,
  runFolderBackup,
} from '@/db/folderBackup';
import { syncRemindersFromDb } from '@/db/reminders';
import { useSettings } from '@/db/settings';
import { backupWarnings, describeBackup, prepareBackup } from '@/lib/backupFormat';
import { daysBetween } from '@/lib/dates';
import { hapticRejected, hapticSaved } from '@/lib/haptics';
import { localeTag } from '@/lib/i18n';
import { useFeature } from '@/state/featurePrefs';
import { useLang, useT } from '@/state/langPrefs';
import { today } from '@/state/devClock';
import { font, radius, space, useTheme } from '@/theme';
import { Body, Button, Card, SectionHeader } from '@/ui/kit';
import { Screen } from '@/ui/Screen';

export default function BackupSettings() {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const autoBackup = useFeature('autoBackup');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const settings = useSettings();
  const folderUri = settings.get(BACKUP_FOLDER_URI_KEY) ?? '';
  const folderName = settings.get(BACKUP_FOLDER_NAME_KEY) ?? '';
  const folderLastRaw = settings.get(BACKUP_FOLDER_LAST_KEY) ?? '';
  const folderFailed = folderLastRaw.startsWith('failed:');
  const folderLast = folderFailed ? '' : folderLastRaw;

  /*
   * The automatic copies, read off the disk rather than watched.
   *
   * There is no live query behind a folder, and there does not need to be: at
   * most one is written per day and it is written at launch, so the list cannot
   * change while this screen is open except by a restore — which reloads it
   * explicitly below.
   */
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const refreshSnapshots = useCallback(() => {
    setSnapshots([...listBeforeRestore(), ...(autoBackup ? listSnapshots() : [])]);
  }, [autoBackup]);
  useEffect(refreshSnapshots, [refreshSnapshots]);

  // A backup file opened from outside the app arrives as `?open=`. Each one is
  // offered once — the confirmation is the guard, not a second tap here. Only
  // a `content://` file: a link from a web page could otherwise name a file
  // inside the app (`src/lib/systemPath.ts`).
  const { open } = useLocalSearchParams<{ open?: string }>();
  const offered = useRef<string | null>(null);
  useEffect(() => {
    if (!open || !/^content:\/\//i.test(open) || offered.current === open) return;
    offered.current = open;
    void restoreFrom(open);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per file, not per render
  }, [open]);

  /** "today", "yesterday", or the date — the same three words the rest of the app uses. */
  function whenTaken(day: string): string {
    const gap = daysBetween(day as never, today());
    if (gap === 0) return tr('backup.today');
    if (gap === 1) return tr('when.yesterday');
    return new Date(`${day}T00:00:00`).toLocaleDateString(localeTag(lang), {
      day: 'numeric',
      month: 'short',
    });
  }

  /**
   * The restore, after a copy of what it replaces. Null when that copy could
   * not be written and the user chose not to go on without it.
   */
  async function replaceWith(text: string): Promise<Awaited<ReturnType<typeof importBackup>> | null> {
    if (!(await saveBeforeRestore())) {
      const goOn = await new Promise<boolean>((resolve) =>
        Alert.alert(
          tr('backup.noCopyTitle'),
          tr('backup.noCopyBody'),
          [
            { text: tr('common.cancel'), style: 'cancel', onPress: () => resolve(false) },
            { text: tr('backup.replace'), style: 'destructive', onPress: () => resolve(true) },
          ],
          { cancelable: true, onDismiss: () => resolve(false) },
        ),
      );
      if (!goOn) return null;
    }
    return importBackup(text);
  }

  /**
   * Restores one of the app's own copies.
   *
   * Deliberately the *same* path a picked file takes — `prepareBackup`, the
   * warnings, the confirmation, `importBackup` — rather than a shortcut. These
   * files were written by this app and could be trusted more, but a restore is
   * a restore: it replaces everything, and the one that takes two taps instead
   * of four is the one that gets tapped by accident.
   */
  async function doRestoreSnapshot(snapshot: Snapshot) {
    setStatus(null);
    let text: string;
    try {
      text = readSnapshot(snapshot.name);
    } catch {
      await hapticRejected();
      setStatus({ tone: 'bad', text: tr('backup.snapshotFailed') });
      return;
    }

    const prepared = prepareBackup(text, today());
    if (!prepared.ok) {
      await hapticRejected();
      setStatus({ tone: 'bad', text: prepared.error });
      return;
    }

    const when = whenTaken(snapshot.day);
    Alert.alert(
      tr('backup.replaceTitle'),
      `${tr('backup.snapshotWarn', { date: when })}\n\n${describeBackup(prepared.counts)}` +
        (prepared.dropped.length ? `\n\n${tr('backup.droppedSettings', { list: prepared.dropped.join(', ') })}` : ''),
      [
        { text: tr('common.cancel'), style: 'cancel' },
        {
          text: tr('backup.replace'),
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            const result = await replaceWith(text);
            setBusy(false);
            if (!result) return;
            if (result.ok) {
              await syncRemindersFromDb();
              await hapticSaved();
              setStatus({ tone: 'ok', text: tr('backup.snapshotRestored', { date: when }) });
              refreshSnapshots();
            } else {
              await hapticRejected();
              setStatus({ tone: 'bad', text: result.error });
            }
          },
        },
      ],
    );
  }

  /**
   * The one the user asked for: a file left on their own storage.
   *
   * Silence on a dismissed picker is deliberate — `saveBackupToFolder` returns
   * null for that, and "the backup could not be saved" over a folder chooser
   * the user closed on purpose is the app calling their decision a fault.
   */
  async function doSave() {
    setBusy(true);
    setStatus(null);
    try {
      const saved = await saveBackupToFolder();
      if (!saved) return;
      await hapticSaved();
      setStatus({ tone: 'ok', text: tr('backup.saved', { name: saved.name }) });
    } catch (e) {
      await hapticRejected();
      setStatus({ tone: 'bad', text: e instanceof Error ? e.message : tr('backup.saveFailed') });
    } finally {
      setBusy(false);
    }
  }

  /** Picks the folder, then writes today's copy into it at once, so the user sees it work. */
  async function doChooseFolder() {
    setBusy(true);
    setStatus(null);
    try {
      const chosen = await chooseBackupFolder();
      if (!chosen) return;
      const result = await runFolderBackup(today());
      if (result === 'failed') {
        await hapticRejected();
        setStatus({ tone: 'bad', text: tr('backup.folderFailed') });
      } else {
        await hapticSaved();
        setStatus({ tone: 'ok', text: tr('backup.folderSet', { name: chosen.name }) });
      }
    } catch (e) {
      await hapticRejected();
      setStatus({ tone: 'bad', text: e instanceof Error ? e.message : tr('backup.saveFailed') });
    } finally {
      setBusy(false);
    }
  }

  async function doExport() {
    setBusy(true);
    setStatus(null);
    try {
      const { shared } = await exportBackup();
      await hapticSaved();
      setStatus({
        tone: 'ok',
        text: tr(shared ? 'backup.written' : 'backup.writtenNoShare'),
      });
    } catch (e) {
      await hapticRejected();
      setStatus({
        tone: 'bad',
        text: e instanceof Error ? e.message : tr('backup.writeFailed'),
      });
    } finally {
      setBusy(false);
    }
  }

  async function doImport() {
    setStatus(null);
    const picked = await DocumentPicker.getDocumentAsync({
      type: ['application/json', 'text/plain', '*/*'],
      copyToCacheDirectory: true,
    });
    if (picked.canceled || !picked.assets?.length) return;
    await restoreFrom(picked.assets[0].uri);
  }

  /**
   * A file to restore, picked here or tapped in a file manager — see
   * `app/+native-intent.tsx`. Either way it is read, checked and confirmed the
   * same; a tapped file never restores on its own.
   */
  async function restoreFrom(uri: string) {
    setStatus(null);
    let text: string;
    try {
      text = readBackupFile(uri);
    } catch {
      await hapticRejected();
      setStatus({ tone: 'bad', text: tr('backup.unreadable') });
      return;
    }

    // Validate before asking, so the confirmation can state what will replace
    // what — and so a file carrying an unstorable row is refused here, with the
    // user's data still in place, rather than after the delete has been issued.
    // `prepareBackup` also converts an older file first, because a version-4
    // backup keeps its category names somewhere version 7 does not look.
    const prepared = prepareBackup(text, today());
    if (!prepared.ok) {
      await hapticRejected();
      setStatus({ tone: 'bad', text: prepared.error });
      return;
    }

    // Said before the file is accepted, not after. A backup is only ever as
    // sound as the database it came from, and the one thing worth knowing
    // beforehand is whether this file is the damaged copy — see `backupWarnings`.
    // Read off the converted rows, which is what would actually be written.
    const warnings = backupWarnings(prepared.tables);
    if (prepared.dropped.length) warnings.push(tr('backup.droppedSettings', { list: prepared.dropped.join(', ') }));

    Alert.alert(
      tr('backup.replaceTitle'),
      tr('backup.replaceBody', {
        what: describeBackup(prepared.counts),
        warnings: warnings.length ? `${warnings.join('\n\n')}\n\n` : '',
      }),
      [
        { text: tr('common.cancel'), style: 'cancel' },
        {
          text: tr('backup.replace'),
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            const result = await replaceWith(text);
            setBusy(false);
            if (!result) return;
            if (result.ok) {
              // The restored categories are a different set with different
              // names and times, and the scheduled reminders still belong to
              // the ones that were just replaced. Reconciling against the new
              // table cancels the strays and schedules what the file asked for.
              await syncRemindersFromDb();
              await hapticSaved();
              setStatus({ tone: 'ok', text: tr('backup.restoredOk') });
              refreshSnapshots();
            } else {
              await hapticRejected();
              setStatus({ tone: 'bad', text: result.error });
            }
          },
        },
      ],
    );
  }

  return (
    <Screen>
      <SectionHeader>{tr('backup.exportHeading')}</SectionHeader>
      <Card>
        <Body dim>{tr('backup.exportBody')}</Body>
        {/* Saving to the phone first, sharing second: a backup is for keeping,
            and the share sheet — which is a list of apps, not of folders — was
            the only way out of here until now. */}
        <Button label={tr('backup.saveBtn')} icon="folder-outline" onPress={doSave} disabled={busy} />
        <Button
          label={tr('backup.exportBtn')}
          variant="ghost"
          icon="share-outline"
          onPress={doExport}
          disabled={busy}
        />
      </Card>

      {/* Between exporting and restoring, because that is what they are: copies
          already made, ready to be restored from. */}
      <SectionHeader>{tr('backup.autoTitle')}</SectionHeader>
      <Card>
        <Body dim>
          {autoBackup ? tr('backup.autoOn', { count: KEEP }) : tr('backup.autoOff')}
        </Body>
        {autoBackup || snapshots.length ? (
          snapshots.length ? (
            <View style={styles.snapshots}>
              {snapshots.map((s) => (
                <View
                  key={s.name}
                  style={[styles.snapshot, { borderColor: t.line, backgroundColor: t.surfaceAlt }]}>
                  <View style={styles.snapshotText}>
                    <Text style={[styles.snapshotDay, { color: t.text }]}>
                      {s.beforeRestore ? tr('backup.beforeRestore', { date: whenTaken(s.day) }) : whenTaken(s.day)}
                    </Text>
                    {s.size !== null ? (
                      <Text style={[styles.snapshotSize, { color: t.textDim }]}>
                        {tr('backup.autoSize', { size: Math.max(1, Math.round(s.size / 1024)) })}
                      </Text>
                    ) : null}
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr('backup.restoreThisA11y', { date: whenTaken(s.day) })}
                    disabled={busy}
                    hitSlop={8}
                    onPress={() => void doRestoreSnapshot(s)}
                    style={({ pressed }) => pressed && styles.pressed}>
                    <Text style={[styles.restore, { color: t.ember }]}>
                      {tr('backup.restoreThis')}
                    </Text>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : (
            <Body dim>{tr('backup.autoNone')}</Body>
          )
        ) : null}
        <Body dim>{tr('backup.autoNote')}</Body>
      </Card>

      {/* The daily copy into a folder of the user's choosing (2026-11-23), so
          it survives an uninstall. See `src/db/folderBackup.ts`. */}
      <SectionHeader>{tr('backup.folderTitle')}</SectionHeader>
      <Card>
        <Body dim>{tr('backup.folderBody', { count: FOLDER_KEEP })}</Body>
        {folderUri ? (
          <>
            <Text style={[styles.snapshotDay, { color: t.text }]}>{folderName || tr('backup.folderChosen')}</Text>
            <Text style={[styles.snapshotSize, { color: folderFailed ? t.ember : t.textDim }]}>
              {folderFailed
                ? tr('backup.folderFailed')
                : folderLast
                  ? tr('backup.folderLast', { date: whenTaken(folderLast) })
                  : tr('backup.folderPending')}
            </Text>
          </>
        ) : null}
        <Button
          label={folderUri ? tr('backup.folderChange') : tr('backup.folderChoose')}
          icon="folder-open-outline"
          variant={folderUri ? 'ghost' : 'primary'}
          disabled={busy}
          onPress={() => void doChooseFolder()}
        />
        {folderUri ? (
          <Button
            label={tr('backup.folderStop')}
            icon="close-outline"
            variant="ghost"
            disabled={busy}
            onPress={() => void forgetBackupFolder()}
          />
        ) : null}
      </Card>

      <SectionHeader>{tr('backup.restoreHeading')}</SectionHeader>
      <Card>
        <Body dim>{tr('backup.restoreBody')}</Body>
        <Button
          label={tr('backup.restoreBtn')}
          variant="danger"
          icon="download-outline"
          onPress={doImport}
          disabled={busy}
        />
      </Card>

      {status ? (
        <View style={styles.status}>
          <Text style={[styles.statusText, { color: status.tone === 'ok' ? t.leaf : t.ember }]}>
            {status.text}
          </Text>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  status: { marginTop: space.lg },
  statusText: { fontSize: font.sm, fontWeight: '600', lineHeight: font.lg },
  snapshots: { gap: space.sm },
  snapshot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.sm,
  },
  snapshotText: { flex: 1 },
  snapshotDay: { fontSize: font.sm, fontWeight: '600' },
  snapshotSize: { fontSize: font.xs },
  restore: { fontSize: font.sm, fontWeight: '700' },
  pressed: { opacity: 0.6 },
});
