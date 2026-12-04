import { useEffect, useRef } from "react";
import { api } from "./api";

/**
 * Polls the dashboard counters in the background. When anything changes
 * (new registration, new certificate request, an approved/rejected row)
 * it fires a `osheq:data` window event so open screens reload themselves.
 */
export default function useLiveData(intervalMs = 12000) {
  const last = useRef("");
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const s = await api.stats();
        const sig = JSON.stringify({
          r: s.counts || s.registrations || {},
          c: s.certificates || {},
          t: s.totals || {},
        });
        if (last.current && sig !== last.current) {
          window.dispatchEvent(new CustomEvent("osheq:data", { detail: s }));
        }
        last.current = sig;
      } catch { /* offline — try again next tick */ }
    };
    tick();
    const id = setInterval(() => { if (!stop) tick(); }, intervalMs);
    const onFocus = () => tick();
    window.addEventListener("focus", onFocus);
    return () => { stop = true; clearInterval(id); window.removeEventListener("focus", onFocus); };
  }, [intervalMs]);
}
