/**
 * Login-free identity (HU-10): the device token lives in browser storage.
 * Any storage access can throw (private mode, blocked storage), so every access is guarded.
 *
 * @packageDocumentation
 */

const TOKEN_KEY = 'nivela.token';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Writes a value, or removes it when `value` is `null`. Without storage, the identity lasts as long as the tab. */
function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: keep working in memory only.
  }
}

let tokenInMemory: string | null = read(TOKEN_KEY);

export function getToken(): string | null {
  return tokenInMemory;
}

export function saveToken(token: string) {
  tokenInMemory = token;
  write(TOKEN_KEY, token);
}

export function forgetIdentity() {
  tokenInMemory = null;
  write(TOKEN_KEY, null);
}

const RETURN_KEY = 'nivela.return';

/**
 * Where to go after the welcome flow, e.g. a room link opened on a phone without identity.
 * Kept in session storage so it does not outlive the tab.
 */
export const returnPath = {
  save(path: string) {
    try {
      sessionStorage.setItem(RETURN_KEY, path);
    } catch {
      // Storage unavailable: the student lands on the worlds screen instead.
    }
  },
  take(): string | null {
    try {
      const path = sessionStorage.getItem(RETURN_KEY);
      sessionStorage.removeItem(RETURN_KEY);
      return path;
    } catch {
      return null;
    }
  },
};

/** Per-exercise answer drafts, so nothing is lost if the connection drops or the tab closes. */
export const drafts = {
  read: (key: string) => read(`nivela.draft.${key}`) ?? '',
  save: (key: string, text: string) => write(`nivela.draft.${key}`, text || null),
  remove: (key: string) => write(`nivela.draft.${key}`, null),
};
