export const MAILBOX = 'fiscalforteatacarejo@gmail.com';
const SENDER = 'support@ciplan.com.br';
const SUBJECT = 'Código de acesso';
const CODE_PATTERN = /\b([0-9]{4,10})\s+é\s+o\s+seu\s+código\s+de\s+acesso\s+único\b/giu;

function exactAddress(header, expected) {
  const found = header.match(/[\w.+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) || [];
  return found.length === 1 && found[0].toLowerCase() === expected;
}

function decode(data) {
  return new TextDecoder().decode(Uint8Array.from(atob(data.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
}

function bodyText(parts) {
  const plain = [], html = [];
  function visit(part) {
    if (!part || part.filename || part.headers?.some(h => h.name?.toLowerCase() === 'content-disposition' && /^attachment\b/i.test(h.value))) return;
    if (part.body?.data?.length && part.body.data.length <= 100_000) {
      if (part.mimeType === 'text/plain') plain.push(decode(part.body.data));
      if (part.mimeType === 'text/html') html.push(decode(part.body.data));
    }
    for (const child of part.parts || []) visit(child);
  }
  visit(parts);
  if (plain.length) return plain.length === 1 ? plain[0] : '';
  if (html.length !== 1) return '';
  const entities = {nbsp:' ',eacute:'é',oacute:'ó',uacute:'ú'};
  return html[0].replace(/<(head|script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<\/?(?:p|div|br|td)\b[^>]*>/gi, ' ').replace(/<[^>]*>/g, '')
    .replace(/&([a-z]+);/gi, (found, name) => entities[name.toLowerCase()] || found)
    .replace(/&#(\d{1,5});/g, (_, value) => String.fromCharCode(Number(value)));
}

export function visibleCode(message, start, now) {
  const at = Number(message.internalDate);
  if (!Number.isSafeInteger(at) || at <= start || at > now || now - at >= 60_000) return null;
  const labels = message.labelIds || [];
  if (!labels.includes('INBOX') || labels.some(label => ['DRAFT','SENT','SPAM','TRASH'].includes(label))) return null;
  const all = name => (message.payload?.headers || []).filter(h => h.name?.toLowerCase() === name).map(h => String(h.value || ''));
  const one = name => {const matching = all(name); return matching.length === 1 ? matching[0] : '';};
  if (!exactAddress(one('from'), SENDER) || !exactAddress(one('to'), MAILBOX) || one('subject') !== SUBJECT) return null;
  const auth = all('authentication-results').filter(value => /^mx\.google\.com\s*;/i.test(value));
  if (auth.length !== 1 || !/\bdkim=pass\b/i.test(auth[0]) ||
      !/\bdmarc=pass\b[^;]*\bheader\.from=ciplan\.com\.br(?=\s|;|$)/i.test(auth[0])) return null;
  const codes = new Set([...bodyText(message.payload).matchAll(CODE_PATTERN)].map(m => m[1]));
  return {code: codes.size === 1 ? [...codes][0] : null};
}

export async function lookupOtp(gmail, start, clock = Date.now) {
  const query = new URLSearchParams({
    q: `in:inbox from:${SENDER} to:${MAILBOX} subject:"${SUBJECT}" after:${Math.floor(start / 1000) - 1}`,
    maxResults: '10', fields: 'messages(id),nextPageToken',
  });
  const listed = await gmail('/messages?' + query);
  if (listed.nextPageToken) return {status:'AMBIGUO'};
  const matches = [];
  const ids = [...new Set((listed.messages || []).map(item => item.id))];
  for (const id of ids) {
    if (!/^[a-f0-9]{5,40}$/.test(id)) throw new Error('Mensagem inválida.');
    const message = await gmail('/messages/' + id + '?format=full&fields=id,internalDate,labelIds,payload');
    if (message.id !== id) throw new Error('Mensagem divergente.');
    const selected = visibleCode(message, start, clock());
    if (selected) matches.push(selected);
  }
  if (!matches.length) return {status:'AGUARDANDO'};
  if (matches.length !== 1 || !matches[0].code) return {status:'AMBIGUO'};
  return {status:'CODIGO', code:matches[0].code};
}
