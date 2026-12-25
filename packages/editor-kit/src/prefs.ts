/** Shared save states shown by every editor. */
export type SaveState = 'saved' | 'saving' | 'offline' | 'error';

/**
 * Optional layout preferences (ribbon collapsed, dock width, composer position). Installed surfaces run in
 * an opaque-origin sandbox without browser storage, so editors never use web storage themselves:
 * a host may supply a scoped preference port; without one, choices last for this session only.
 */
export type ShellPreferences = {
  get(key: string): string | null;
  set(key: string, value: string | null): void;
};

/** In-memory preferences: the default when the host offers no preference port. */
export function sessionPreferences(): ShellPreferences {
  const values = new Map<string, string>();
  return {
    get: (key) => values.get(key) ?? null,
    set: (key, value) => {
      if (value === null) values.delete(key);
      else values.set(key, value);
    },
  };
}

/** Never throws: a failing host port must not break the editor. */
export function readPref(prefs: ShellPreferences | undefined, key: string): string | null {
  try {
    return prefs?.get(key) ?? null;
  } catch {
    return null;
  }
}
export function writePref(prefs: ShellPreferences | undefined, key: string, value: string | null) {
  try {
    prefs?.set(key, value);
  } catch {
    /* preference not kept; layout still works */
  }
}
