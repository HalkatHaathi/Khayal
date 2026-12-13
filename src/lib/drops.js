const KEY = 'khyal-access';
/** 'teaser' before early access, 'early' while only code holders get in, 'open' once public. The database enforces the same times. */
export const phase = (d, now = Date.now()) => (now >= Date.parse(d.public_at) ? 'open' : now >= Date.parse(d.early_at) ? 'early' : 'teaser');

// shortcut: one remembered code at a time; keep one per drop if two drops ever run early access together
export const storedAccess = () => { try { const a = JSON.parse(localStorage.getItem(KEY)); return a?.slug && a?.code ? a : null; } catch { return null; } };
export const saveAccess = (slug, code) => { try { localStorage.setItem(KEY, JSON.stringify({ slug, code: code.trim().toUpperCase() })); } catch { /* private mode: the code is simply not remembered */ } };
