import { createContext, useContext } from 'react';

/**
 * How much of the foot of a tab screen the floating tab bar covers.
 *
 * The bar floats over the content since the 2026-10-02 redesign, so a screen
 * scrolled to its end would otherwise leave its last card underneath it. The
 * tabs layout provides the figure and `Screen` pads by it. Zero everywhere
 * outside the tabs, and on Read, whose bar stays docked.
 */
export const TabInset = createContext(0);

export function useTabInset(): number {
  return useContext(TabInset);
}
