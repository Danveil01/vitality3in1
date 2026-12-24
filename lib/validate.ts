/**
 * Checks for the order and contact forms. Used in the browser (instant feedback)
 * and again on the server (so nobody can skip them).
 */

/** Ghana mobile network prefixes (after the 0) plus landline area codes 03x. */
const MOBILE_PREFIXES = ["20", "23", "24", "25", "26", "27", "28", "50", "53", "54", "55", "56", "57", "59"];

/**
 * Turns any Ghana number format into 0XXXXXXXXX, or returns null if it isn't a real-looking number.
 * Accepts: 0241234567, 024 123 4567, 024-123-4567, +233241234567, 233241234567, +233 (0)24...
 */
export function normalizeGhanaPhone(input: string): string | null {
  let d = String(input ?? "").replace(/[\s\-().]/g, "");
  if (!/^\+?\d+$/.test(d)) return null; // letters such as "O58"
  d = d.replace(/^\+/, "");
  if (d.startsWith("00233")) d = d.slice(5);
  else if (d.startsWith("233")) d = d.slice(3);
  if (d.length === 9) d = "0" + d;
  if (!/^0\d{9}$/.test(d)) return null;
  const prefix = d.slice(1, 3);
  if (!MOBILE_PREFIXES.includes(prefix) && !/^3\d$/.test(prefix)) return null;
  const rest = d.slice(3);
  if (/^(\d)\1+$/.test(rest)) return null; // 0244444444, 0240000000
  if ("0123456789".includes(rest) || "9876543210".includes(rest)) return null; // 0241234567
  return d;
}

/** 0241234567 → "024 123 4567" (for showing back to the customer). */
export const prettyPhone = (p: string) => (/^0\d{9}$/.test(p) ? `${p.slice(0, 3)} ${p.slice(3, 6)} ${p.slice(6)}` : p);

/** 0241234567 → 233241234567 (for WhatsApp links). */
export const intlPhone = (p: string) => {
  const n = normalizeGhanaPhone(p);
  return n ? "233" + n.slice(1) : p.replace(/\D/g, "");
};

const LETTERS = /\p{L}/u;

export function checkName(input: string): string | null {
  const name = input.trim().replace(/\s+/g, " ");
  if (!name) return "Please enter your full name.";
  if (/\d/.test(name)) return "Your name should not contain numbers.";
  if (!/^[\p{L}][\p{L}'’.\- ]*$/u.test(name)) return "Please use letters only in your name.";
  const words = name.split(" ").filter((w) => [...w].filter((c) => LETTERS.test(c)).length >= 2);
  if (words.length < 2) return "Please enter your first name and last name.";
  if (words.every((w) => w === w.toUpperCase() && w.length <= 4 && !/[aeiouy]/i.test(w)))
    return "Please enter your real first name and last name.";
  return null;
}

export function checkAddress(input: string): string | null {
  const a = input.trim().replace(/\s+/g, " ");
  if (!a) return "Please enter your town or area.";
  // A town name alone is fine (e.g. "Techiman", "Tanoso"); a landmark is optional.
  // Rejects junk like "Kk" or "VHH": needs a real word with a vowel (Ho and Wa are fine).
  const words = a.split(/[\s,./-]+/).map((w) => [...w].filter((c) => LETTERS.test(c)).join(""));
  const real = words.some((w) => w.length >= 2 && /[aeiouy]/i.test(w) && !/^(.)\1+$/i.test(w));
  if (!real) return "Please enter your town or area (e.g. Techiman, Tanoso). You can add a landmark if you like.";
  return null;
}

export function checkPhone(input: string, label = "phone number"): string | null {
  if (!String(input ?? "").trim()) return `Please enter your ${label}.`;
  return normalizeGhanaPhone(input)
    ? null
    : `Please enter a valid Ghana ${label}: 10 digits starting with 0 (e.g. 024 555 0123) or +233.`;
}

export const checkEmail = (input: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(input.trim()) ? null : "Please enter a valid email address.";

export type OrderFields = { name: string; phone: string; phoneConfirm: string; address: string; email?: string };

/** All order-form problems, by field. Empty object = OK. */
export function checkOrder(f: OrderFields): Partial<Record<keyof OrderFields, string>> {
  const errors: Partial<Record<keyof OrderFields, string>> = {};
  const name = checkName(f.name);
  if (name) errors.name = name;
  const phone = checkPhone(f.phone);
  if (phone) errors.phone = phone;
  else if (normalizeGhanaPhone(f.phoneConfirm) !== normalizeGhanaPhone(f.phone))
    errors.phoneConfirm = "The two phone numbers don't match. Please check them.";
  const address = checkAddress(f.address);
  if (address) errors.address = address;
  if (f.email?.trim()) {
    const email = checkEmail(f.email);
    if (email) errors.email = email;
  }
  return errors;
}

export type ContactFields = { name: string; email: string; phone?: string; message: string };

export function checkContact(f: ContactFields): Partial<Record<keyof ContactFields, string>> {
  const errors: Partial<Record<keyof ContactFields, string>> = {};
  const name = checkName(f.name);
  if (name) errors.name = name;
  const email = checkEmail(f.email);
  if (email) errors.email = email;
  if (f.phone?.trim()) {
    const phone = checkPhone(f.phone);
    if (phone) errors.phone = phone;
  }
  const msg = f.message.trim();
  if (msg.length < 10 || [...msg].filter((c) => LETTERS.test(c)).length < 5)
    errors.message = "Please write a short message (at least a few words).";
  return errors;
}
