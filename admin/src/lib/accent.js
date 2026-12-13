/** The admin's "secondary colour" (replaces the black of buttons and dark bars) -> the CSS variables to set. Anything that is not #rrggbb sets nothing. */
export function accentVars(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return {};
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const hi = '#' + [r, g, b].map((c) => Math.round(c * 0.8).toString(16).padStart(2, '0')).join(''); // 20% darker for hover
  return { '--btn': hex, '--night': hex, '--btn-hi': hi, '--btn-fg': (r * 299 + g * 587 + b * 114) / 255000 > 0.6 ? '#111111' : '#ffffff' }; // dark text on light colours
}
