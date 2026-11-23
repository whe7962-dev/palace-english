import type { Phoneme } from '../../types/course';

interface Props {
  phonemes: Phoneme[];
  activeId?: string | null;
  showAll?: boolean;
}

export function IpaStaff({ phonemes, activeId, showAll = false }: Props) {
  return (
    <div className="staff-wrap">
      <div className="ipa-staff" aria-label="国际音标四线格">
        {[18, 34, 50, 66].map((top) => (
          <div key={top} className="line" style={{ top: `${top}px` }} />
        ))}
        <div className="staff-symbols">
          {phonemes.map((phoneme) => {
            const isCurrent = Boolean(activeId) && phoneme.id === activeId;
            const className = isCurrent || (showAll && !activeId) ? 'symbol active' : 'symbol';
            return (
              <span key={phoneme.id} className={className}>
                {phoneme.teachingIpa}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
