export const SALES_AREAS = [
  { id: 'sales', title: 'Vendas', description: 'Pedidos, balcão e representantes.', screens: [['painelUnicoVendas', 'Vendas']], more: [['balcao', 'Balcão'], ['externas', 'Vendas externas'], ['clientes', 'Carga direta'], ['diretas', 'Entregas e notas'], ['prospeccao', 'Inteligência comercial']] },
  { id: 'purchases', title: 'Compras', description: 'Pedidos ao fornecedor e notas de entrada.', screens: [['comprasFornecedor', 'Pedidos ao fornecedor']], more: [['painelCompras', 'Notas de entrada'], ['compraForte', 'Reposição de estoque']] },
  { id: 'loads', title: 'Cargas', description: 'Ordens de serviço, carregamento e fretes.', screens: [['painelCargas', 'Cargas']], more: [['planejamento', 'Planejar carga'], ['ordensCarregamento', 'Ordem de carregamento'], ['freteSolicitacoes', 'Fretes'], ['motorista', 'Motoristas e veículos'], ['todasCargas', 'Consulta histórica']] },
  { id: 'pallets', title: 'Estoque e Pallets', description: 'Estoque físico e controle de pallets.', screens: [['estoque', 'Estoque']], more: [['paletes', 'Pallets']] }
];
export const areaScreens = area => [...area.screens, ...area.more];
export const salesAreaFor = screen => SALES_AREAS.find(area => areaScreens(area).some(([id]) => id === screen));
export const visibleSalesAreas = canAccess => SALES_AREAS.map(area => ({ ...area, entry: areaScreens(area).find(([id]) => canAccess(id))?.[0] })).filter(area => area.entry);
export const salesBottomTab = screen => salesAreaFor(screen)?.screens[0][0] || screen;
