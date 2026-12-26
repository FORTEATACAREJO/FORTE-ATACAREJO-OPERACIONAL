export function workspaceNavigation(canGroup, canScreen) {
  const item = (id, label, icon, screens = [id], groups = []) => ({ id, label, icon, screens, groups });
  const main = [item('home', 'Início', 'home')];
  const more = [];
  function section(target, label, icon, screens) {
    const id = screens.find(screen => canScreen(screen));
    if (id) target.push(item(id, label, icon, screens));
  }

  section(main, 'Vendas', 'file', ['painelUnicoVendas', 'externas', 'balcao', 'clientes', 'diretas']);
  section(main, 'Atendimento WhatsApp', 'users', ['whatsapp']);
  section(main, 'Compras', 'box', ['comprasFornecedor', 'painelCompras', 'compraForte']);
  section(main, 'Cargas', 'truck', ['painelCargas', 'ordensCarregamento', 'planejamento', 'todasCargas', 'freteSolicitacoes', 'motorista']);
  section(main, 'Estoque e Pallets', 'box', ['estoque', 'paletes']);
  if (canGroup('cadastros')) main.push(item('group:cadastros', 'Cadastros', 'users', ['fornecedores'], ['cadastros', 'fornecedores']));
  else if (canScreen('fornecedores')) more.push(item('fornecedores', 'Fornecedores', 'box'));

  section(more, 'Inteligência comercial', 'file', ['prospeccao']);
  section(more, 'Conferência de documentos', 'check', ['conferencia']);
  if (canGroup('financeiro')) more.push(item('group:financeiro', 'Financeiro e cobranças', 'money', ['itau'], ['financeiro', 'cobrancas']));
  else section(more, 'Cobranças', 'money', ['itau']);
  section(more, 'Relatórios', 'file', ['relatorios']);
  if (canGroup('integracoes')) more.push(item('group:integracoes', 'Integrações', 'grid', ['gmail', 'integracoes', 'integracoesFinanceiras'], ['integracoes']));
  return { main, more };
}

export function workspaceItemActive(item, screen, group) {
  return item.id === screen || item.screens.includes(screen) || (screen.startsWith('group:') && item.groups.includes(group));
}
