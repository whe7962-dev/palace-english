// A demonstration the learner already played cannot count as an unfamiliar voice on a retest.
const prefix = 'palace-english.heard-example.v1.';

export function markHeardExample(mediaId: string) {
  try {
    sessionHeard.add(mediaId);
    localStorage.setItem(prefix + mediaId, '1');
  } catch { /* The current session still remembers the example. */ }
}

const sessionHeard = new Set<string>();

export function hasHeardExample(mediaId: string) {
  if (sessionHeard.has(mediaId)) return true;
  try { return localStorage.getItem(prefix + mediaId) === '1'; } catch { return false; }
}
