import { requireOptionalNativeModule } from 'expo';

/**
 * Prayer alarms on Android's alarm clock — see the Kotlin in
 * `android/src/main/java/expo/modules/taahudalarm/`. Optional: absent in jest
 * and anywhere the native side is not built in, and the app then keeps the
 * adhan on expo-notifications as before.
 */
type Native = {
  setSchedule(json: string): Promise<void>;
  setCards(json: string): Promise<void>;
  takeOpen(): Promise<string | null>;
  scheduled(): Promise<string>;
  firedLog(): Promise<string>;
  test(json: string): Promise<void>;
  status(): Promise<string>;
  openSettings(which: AlarmSetting): Promise<void>;
  stopNow(): Promise<void>;
};

export type AlarmSetting = 'exact' | 'fullScreen' | 'battery' | 'notifications' | 'overlay' | 'channel' | 'app';

export type AlarmStatus = {
  exact: boolean;
  fullScreen: boolean;
  battery: boolean;
  notifications: boolean;
  alarmVolume: number;
  alarmVolumeMax: number;
  /** "Display over other apps": the alarm screen can open while the phone is in use. */
  overlay?: boolean;
  /** The alarm channel is still at High importance and switched on. */
  channelOk?: boolean;
};

export type QueuedAlarm = { id: string; at: number; kind: string };
export type FiredAlarm = { id: string; at: number; firedAt: number; kind: string; played: boolean };

const native = requireOptionalNativeModule<Native>('TaahudAlarm');

export const alarmsAvailable = native !== null;

export async function setAlarmSchedule(entries: readonly object[]): Promise<void> {
  await native?.setSchedule(JSON.stringify(entries));
}

/** The reminders, each to be shown as a card. Replaces only the last such list. */
export async function setCardSchedule(entries: readonly object[]): Promise<void> {
  await native?.setCards(JSON.stringify(entries));
}

/** The screen a tapped card asked for, once; null when none did. */
export async function takeCardOpen(): Promise<string | null> {
  return (await native?.takeOpen()) ?? null;
}

/** The prayer alarms queued — not the reminder cards, which are listed on their own screens. */
export async function queuedAlarms(): Promise<QueuedAlarm[]> {
  return native ? (JSON.parse(await native.scheduled()) as QueuedAlarm[]).filter((a) => a.kind !== 'card') : [];
}

export async function firedAlarms(): Promise<FiredAlarm[]> {
  return native ? (JSON.parse(await native.firedLog()) as FiredAlarm[]) : [];
}

export async function testAlarm(entry: object): Promise<void> {
  await native?.test(JSON.stringify(entry));
}

export async function alarmStatus(): Promise<AlarmStatus | null> {
  return native ? (JSON.parse(await native.status()) as AlarmStatus) : null;
}

export async function openAlarmSetting(which: AlarmSetting): Promise<void> {
  await native?.openSettings(which);
}
