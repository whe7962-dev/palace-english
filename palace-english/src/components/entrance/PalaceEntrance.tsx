import { useEffect, useRef, useState } from 'react';
import { frontVowelsUnit } from '../../data/frontVowelsUnit';
import { loadProgress } from '../../storage/progressPersistence';
import './entrance.css';

export function PalaceEntrance() {
  const [opening, setOpening] = useState(false);
  const [resuming] = useState(() => loadProgress(frontVowelsUnit).currentStep !== 'meet-group');
  const presses = useRef(0);

  useEffect(() => {
    if (!opening) return;
    const timer = window.setTimeout(enter, 900);
    return () => window.clearTimeout(timer);
  }, [opening]);

  function enter() {
    window.location.hash = 'lesson';
  }

  function open() {
    presses.current++;
    if (presses.current >= 3 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      enter();
      return;
    }
    setOpening(true);
  }

  return <main className="palace-entrance">
    <h1>宫殿式英语</h1>
    <div className={opening ? 'palace-door is-opening' : 'palace-door'} aria-hidden="true">
      <div className="palace-door-leaf" />
      <div className="palace-door-leaf" />
    </div>
    <button type="button" className="btn btn-primary" onClick={open} data-testid="enter-palace">
      {opening ? '正在开门' : resuming ? '继续学习' : '开始学习'}
    </button>
    <p>连点三次可直接进入</p>
  </main>;
}
