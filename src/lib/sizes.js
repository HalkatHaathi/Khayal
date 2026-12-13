export const SIZES = ['S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', '5XL', '6XL'];
export const BUST = ['36', '38', '40', '42', '44', '46', '48', '50', '52', '54', '56']; // numeric sizes = bust in inches
export const WAIST = ['28', '30', '32', '34', '36'];
/** Letters first in their own order, then numbers ascending (so 36 and 54 sort right whichever list they came from). */
const rank = (s) => (SIZES.includes(s) ? SIZES.indexOf(s) : /^\d+$/.test(s) ? 100 + Number(s) : 999);
export const bySize = (a, b) => rank(a) - rank(b) || a.localeCompare(b);
