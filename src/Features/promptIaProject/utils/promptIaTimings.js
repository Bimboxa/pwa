// Wall-clock time spent per step of a Prompt IA import, summed over the
// calls of the step, to tell where an import spends its time.
//
// Pure: no import, so it runs under `node --test`.

const now = () =>
  typeof performance !== "undefined" ? performance.now() : Date.now();

const phases = new Map();

/**
 * Runs `fn` and adds its duration to the step `label`.
 *
 * @template T
 * @param {string} label
 * @param {() => Promise<T>|T} fn
 * @returns {Promise<T>}
 */
export async function timePromptIaPhase(label, fn) {
  const start = now();
  try {
    return await fn();
  } finally {
    const phase = phases.get(label) ?? { ms: 0, calls: 0 };
    phase.ms += now() - start;
    phase.calls += 1;
    phases.set(label, phase);
  }
}

/**
 * Steps timed since the last report, in the order they first ran, then
 * forgotten.
 *
 * @returns {Array<{step: string, seconds: number, calls: number}>}
 */
export function takePromptIaTimings() {
  const rows = [...phases].map(([step, { ms, calls }]) => ({
    step,
    seconds: Math.round(ms / 100) / 10,
    calls,
  }));
  phases.clear();
  return rows;
}

/** Logs the steps timed since the last report (nothing when none ran). */
export function reportPromptIaTimings(title = "Prompt IA import") {
  const rows = takePromptIaTimings();
  if (rows.length === 0) return;
  console.info(`[promptIa] ${title} — time per step`);
  console.table(rows);
}
