/** Fortschritt und Diagnosemeldungen ausgeben. */
import { els } from '../basis/kontext.mjs';

export function setStatus(text, pct = null) {
  els.statusText.textContent = text;
  if (pct == null) {
    els.statusPct.textContent = '';
    return;
  }
  const v = Math.max(0, Math.min(100, pct));
  els.progress.value = v;
  els.statusPct.textContent = `${Math.round(v)} %`;
}
export function debug(text) {
  els.debug.textContent += `${text}\n`;
  els.debug.scrollTop = els.debug.scrollHeight;
}
