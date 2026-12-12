import assert from 'node:assert/strict';
import test from 'node:test';
import {lookupOtp,visibleCode} from './mail.mjs';

const start = Date.parse('2026-12-11T18:00:00Z'), now = start + 10_000;
const message = (id='a0101',receivedAt=start+1000) => ({
  id, internalDate:String(receivedAt), labelIds:['INBOX'],
  payload:{
    mimeType:'text/html',
    headers:[
      {name:'From',value:'Vicat <support@ciplan.com.br>'},
      {name:'To',value:'fiscalforteatacarejo@gmail.com'},
      {name:'Subject',value:'Código de acesso'},
      {name:'Authentication-Results',value:'mx.google.com; dkim=pass; dmarc=pass header.from=ciplan.com.br'},
    ],
    body:{data:Buffer.from('<p>Caro usuário, <b>001234</b> &eacute; o seu Código de acesso único.</p>').toString('base64url')},
  },
});

test('lê o código fictício de uma mensagem autenticada e posterior ao desafio', () => {
  assert.deepEqual(visibleCode(message(),start,now),{code:'001234'});
  assert.equal(visibleCode(message('a0101',start),start,now),null);
  assert.equal(visibleCode(message('a0101',now+1),start,now),null);
});

test('ignora remetentes falsos e resultados de autenticação divergentes', () => {
  const fake=message();
  fake.payload.headers[0].value='support@ciplan.com.br <fake@example.test>';
  assert.equal(visibleCode(fake,start,now),null);
  const bad=message();
  bad.payload.headers[3].value='mx.google.com; dkim=pass; dmarc=pass header.from=example.test';
  assert.equal(visibleCode(bad,start,now),null);
});

test('busca só a caixa de entrada e recusa mensagens ambíguas', async () => {
  const client=async path=>{
    if(path.startsWith('/messages?')){
      const params=new URLSearchParams(path.split('?')[1]);
      assert.match(params.get('q'),/^in:inbox from:support@ciplan\.com\.br/);
      return {messages:[{id:'a0101'},{id:'a0102'}]};
    }
    return message(path.split('/').at(-1).split('?')[0]);
  };
  assert.deepEqual(await lookupOtp(client,start,()=>now),{status:'AMBIGUO'});
});

test('recusa mensagem ao atingir 60 segundos e mantém a busca em espera', async () => {
  const mail = message();
  const receivedAt = Number(mail.internalDate);
  const client = async path => path.startsWith('/messages?')
    ? {messages:[{id:mail.id}]} : mail;

  assert.deepEqual(await lookupOtp(client, start, () => receivedAt + 59_999),
    {status:'CODIGO', code:'001234'});
  assert.deepEqual(await lookupOtp(client, start, () => receivedAt + 60_000),
    {status:'AGUARDANDO'});
});

test('recusa dois códigos distintos em uma única mensagem', async () => {
  const mail = message();
  mail.payload.body.data = Buffer.from(
    '001234 é o seu código de acesso único. 004321 é o seu código de acesso único.',
  ).toString('base64url');
  const client = async path => path.startsWith('/messages?')
    ? {messages:[{id:mail.id}]} : mail;

  assert.deepEqual(await lookupOtp(client, start, () => now), {status:'AMBIGUO'});
});

test('recusa resultado paginado sem baixar mensagens', async () => {
  const client = async path => {
    assert.ok(path.startsWith('/messages?'));
    return {messages:[{id:'a0101'}], nextPageToken:'pagina-ficticia'};
  };

  assert.deepEqual(await lookupOtp(client, start, () => now), {status:'AMBIGUO'});
});

test('recusa remetente diferente no mesmo domínio e cabeçalhos duplicados', () => {
  const masked = message();
  masked.payload.headers[0].value = 'SUPPORT <automacao@ciplan.com.br>';
  assert.equal(visibleCode(masked, start, now), null);
  const duplicate = message();
  duplicate.payload.headers.push({...duplicate.payload.headers[0]});
  assert.equal(visibleCode(duplicate, start, now), null);
});
