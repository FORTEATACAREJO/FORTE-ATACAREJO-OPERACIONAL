const destination = new URL(window.location.href);
if (destination.hostname === 'pedidos-ft.onrender.com') {
 destination.hostname = 'forte-vendas.onrender.com';
}
destination.pathname = '/';
destination.searchParams.set('forte_view', 'comprasFornecedor');
window.location.replace(destination);
