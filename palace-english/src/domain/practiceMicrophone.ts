// Classroom recordings have priority over a notebook dictation, including while the
// browser is waiting for the learner to grant microphone access.
const listeners = new Set<() => void>();
let owners = 0;

export function practiceMicBusy() { return owners > 0; }

export function subscribePracticeMic(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function claimPracticeMic() {
  owners++;
  if (owners === 1) listeners.forEach(notify => notify());
  let released = false;
  return () => {
    if (released) return;
    released = true;
    owners--;
    if (owners === 0) listeners.forEach(notify => notify());
  };
}
