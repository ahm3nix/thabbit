import { create } from 'zustand';

import { type Vision } from '@/db/schema';

/**
 * Which of the two main categories — Seeing or Memory — the user is looking at.
 *
 * Shared by Today and Tracking so switching side on one screen holds on the other:
 * they are two halves of the same session's work, not two unrelated views.
 *
 * Not persisted. Which side you are on is where you are right now, not a fact
 * about your revision, so it stays out of SQLite.
 */
type VisionPrefs = {
  vision: Vision;
  setVision: (v: Vision) => void;
};

export const useVisionPrefs = create<VisionPrefs>((set) => ({
  vision: 'memory',
  setVision: (vision) => set({ vision }),
}));

/**
 * How each side is labelled, in one place so the screens cannot disagree.
 *
 * Catalogue keys rather than words, since the label follows the interface
 * language. `VISION_LABEL_AR` is a different thing and stays: the switch shows
 * the Arabic term *beside* the label whatever language the app is in, because
 * "حفظ" and "نظر" are the words these two are actually called by the people who
 * use them, and dropping them in the English interface would lose that.
 */
export const VISION_LABEL: Record<Vision, 'vision.memory' | 'vision.sight'> = {
  memory: 'vision.memory',
  seeing: 'vision.sight',
};

export const VISION_LABEL_AR: Record<Vision, string> = {
  memory: 'حفظ',
  seeing: 'نظر',
};

export const VISION_ICON: Record<Vision, 'bulb-outline' | 'eye-outline'> = {
  memory: 'bulb-outline',
  seeing: 'eye-outline',
};
