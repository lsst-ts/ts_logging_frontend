/**
 * External store tracking the most recent `Last-Modified` response header
 * among the data requests made for the current view.
 *
 * The Scientific Nightly Digest serves pre-generated static files, whose
 * `Last-Modified` header tells when each file was last (re)generated. The
 * sidebar shows the newest of them as the "Last data update" time.
 *
 * Every view change (page, dayobs range or telescope) starts a new generation
 * with `resetLastModified`. Requests capture the generation when they start
 * (`getLastModifiedGeneration`) and pass it back when recording, so responses
 * to requests made for a previous view are ignored.
 */

import { useSyncExternalStore } from "react";

let latest = null;
let generation = 0;
const listeners = new Set();

function emit() {
  listeners.forEach((listener) => listener());
}

/**
 * Current generation, to be captured when a request starts.
 * @returns {number}
 */
export function getLastModifiedGeneration() {
  return generation;
}

/**
 * Forget the recorded timestamp and start a new generation.
 */
export function resetLastModified() {
  generation += 1;
  if (latest !== null) {
    latest = null;
    emit();
  }
}

/**
 * Record a `Last-Modified` header value, keeping the newest one seen.
 *
 * @param {string|null} headerValue - The raw `Last-Modified` header value.
 * @param {number} requestGeneration - The generation captured when the request started.
 */
export function recordLastModified(headerValue, requestGeneration) {
  if (!headerValue || requestGeneration !== generation) return;
  const time = Date.parse(headerValue);
  if (Number.isNaN(time)) return;
  if (latest === null || time > latest) {
    latest = time;
    emit();
  }
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return latest;
}

/**
 * React hook returning the newest recorded `Last-Modified` time.
 * @returns {number|null} Milliseconds since the epoch, or null when unknown.
 */
export function useLastModified() {
  return useSyncExternalStore(subscribe, getSnapshot);
}
