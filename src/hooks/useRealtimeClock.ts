import { useEffect, useState } from 'react';
import { getRealtimeClockStr, getRealtimeDateISO } from '../utils/operations';

export function useRealtimeClock() {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return {
    now,
    dateISO: getRealtimeDateISO(now),
    clockStr: getRealtimeClockStr(now),
  };
}
