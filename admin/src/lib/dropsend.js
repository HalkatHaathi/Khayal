/** The link that opens early access for one person, and the WhatsApp chat pre-filled with it. */
export const personalLink = (store, slug, code) => `${store.replace(/\/$/, '')}/drops/${slug}?code=${code}`;

export const opensAt = (v) => new Date(v).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }) + ' IST';

export const message = (drop, s, store) => `Hi ${(s.name || '').trim().split(/\s+/)[0] || 'there'}, this is KHYAL. Your early access to ${drop.title} opens ${opensAt(drop.early_at)}, a day before everyone else.\n\nYour personal link: ${personalLink(store, drop.slug, s.code)}\nCode: ${s.code} (works for 2 orders)\n\nReply STOP if you would rather not hear from us.`;

export const whatsappUrl = (phone, text) => `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;

/** CSV that a spreadsheet will not run: sign-up names are typed by strangers, so a leading = + - @ is defused. */
export const csv = (rows) => rows.map((r) => r.map((v) => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; }).join(',')).join('\r\n');
