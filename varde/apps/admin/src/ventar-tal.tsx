import { useEffect, useState } from 'react';
import { useWork } from './ventar.js';

/** How much waits, beside «I dag» (2.35). The page that was asked for comes first: this asks when it stands. */
export function VentarTal() {
  const [calm, setCalm] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setCalm(true), 1500);
    return () => clearTimeout(timer);
  }, []);
  return calm ? <Tal /> : null;
}
function Tal() {
  const work = useWork(true);
  const n = work.all().length;
  // Half a list is no number to go by.
  if (!work.loaded || !n) return null;
  return (
    <span className="nav-tal">
      {n}
      <span className="sr-only"> ting ventar</span>
    </span>
  );
}
