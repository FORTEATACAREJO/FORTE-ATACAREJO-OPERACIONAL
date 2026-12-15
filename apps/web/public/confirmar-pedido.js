const token = new URLSearchParams(location.hash.slice(1)).get('t') || '';
const form = document.querySelector('form');
const button = form.querySelector('button');
const status = document.querySelector('#status');
if (location.hash) history.replaceState(null, '', location.pathname);
if (!/^[\w-]{1,600}\.[0-9a-f]{64}$/.test(token)) {
  form.hidden = true;
  status.textContent = 'Abra o link de confirmação na mensagem do pedido.';
}
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (button.disabled) return;
  button.disabled = true;
  status.textContent = 'Registrando confirmação…';
  try {
    const endpoint = 'https://gtwecfyffjszghnvtlzr.supabase.co/functions/v1/order-communications/confirmar-pedido';
    const body = new URLSearchParams({ t: token, numero: form.elements.numero.value.trim() });
    const response = await fetch(endpoint, { method: 'POST', body, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw Error('Confirmação não registrada.');
    status.textContent = 'Número recebido. Obrigado pela confirmação.';
    form.hidden = true;
  } catch {
    status.textContent = 'Não foi possível confirmar por este link. Responda à mensagem do pedido com o número oficial.';
  } finally {
    button.disabled = false;
  }
});
