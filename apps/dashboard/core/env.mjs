// Env values of the dashboard server and its route modules. Pure functions; each call reads process.env again.

/**
 * Reads the env value `name` as a number of ms. Gives the value when it is a finite number >= 0 and not over `max`.
 * Gives `def` when the value is not set, empty, not a number, below 0 or over `max`. The value '0' gives 0.
 */
export function envMs(name, def, max = Infinity) {
  const raw = String(process.env[name] ?? '').trim();
  const v = raw === '' ? NaN : Number(raw);
  return Number.isFinite(v) && v >= 0 && v <= max ? v : def;
}
