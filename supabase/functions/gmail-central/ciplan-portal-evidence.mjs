const encoder = new TextEncoder();

function evidence(company, row) {
 return encoder.encode(JSON.stringify(['ciplan-portal-v1', company, row.numero, row.os, row.messageId,
  row.receivedAt, row.subject, row.frete, row.prazo,
  row.itens.map(item => [item.codigo, item.produto, item.qtd])]));
}

async function key(secret, usage) {
 return crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC', hash:'SHA-256'}, false, [usage]);
}

export async function signCiplanPortalOrder(secret, company, row) {
 const signature = await crypto.subtle.sign('HMAC', await key(secret, 'sign'), evidence(company, row));
 return Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function verifyCiplanPortalOrder(secret, company, row) {
 if (!/^[a-f0-9]{64}$/.test(row.signature || '') || !Array.isArray(row.itens)) return false;
 const signature = Uint8Array.from(row.signature.match(/../g), pair => Number.parseInt(pair, 16));
 return crypto.subtle.verify('HMAC', await key(secret, 'verify'), signature, evidence(company, row));
}
