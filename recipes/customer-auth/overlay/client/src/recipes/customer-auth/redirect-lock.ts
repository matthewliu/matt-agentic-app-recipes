/**
 * One Google or Apple redirect at a time on the page.
 *
 * A press of a redirect button takes the lock before its start request: a customer form's
 * Google or Apple button, or the host login screen's "App owner? Sign in" link. While one press
 * holds the lock, every other redirect and code button on the page stays disabled. The holder
 * gives the lock back when its start fails. A page that the browser restores from its back
 * cache gives it back too, because the started flow is spent.
 *
 * The lock is in memory only. It holds no code, intent, or token.
 */

import { useSyncExternalStore } from "react";

/** A redirect that has not replaced the page by then was stopped. */
export const LEAVE_TIMEOUT_MS = 10_000;

let holder: object | null = null;
const listeners = new Set<() => void>();

function set(value: object | null) {
  holder = value;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const locked = () => holder !== null;
// The exported static page renders with no lock.
const unlocked = () => false;

/**
 * Take the lock. Returns the function that gives it back, or null while another press holds
 * it. The function gives back only this hold, so a late call cannot end a later press's hold.
 */
export function takeRedirectLock(): (() => void) | null {
  if (holder !== null) return null;
  listen();
  const hold = {};
  set(hold);
  return () => {
    if (holder === hold) set(null);
  };
}

/** Whether a press on this page holds the lock now. */
export function isRedirectLocked(): boolean {
  return holder !== null;
}

/** True while any press on the page holds the lock. Disable redirect and code buttons then. */
export function useRedirectLocked(): boolean {
  return useSyncExternalStore(subscribe, locked, unlocked);
}

let listening = false;

// A page from the back cache left for the provider earlier. Its proof is spent. The first
// press adds the listener, so the static page export never needs a browser window.
function listen() {
  if (listening || typeof globalThis.addEventListener !== "function") return;
  listening = true;
  globalThis.addEventListener("pageshow", (event) => {
    if ((event as PageTransitionEvent).persisted && holder !== null) set(null);
  });
}
