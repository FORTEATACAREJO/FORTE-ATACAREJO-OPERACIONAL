import {salesAreaFor,visibleSalesAreas} from './operations-navigation.mjs';
import './operations-navigation.css';
export function OperationsMenu({canAccess,onNavigate}){
 const areas=visibleSalesAreas(canAccess);
 return <section className="operations-home"><header><h2>OPERAÇÃO</h2><p>Vendas, compras e pallets, com as cargas em um único painel logístico.</p></header><nav aria-label="Painéis de trabalho" className="operations-menu">{areas.map(area=><button type="button" key={area.id} onClick={()=>onNavigate(area.entry)}><strong>{area.title}</strong><span>{area.description}</span></button>)}</nav></section>;
}
export function OperationContextNav({screen,canAccess,onNavigate,compact=false}){
 const area=salesAreaFor(screen);if(!area||!canAccess(screen))return null;
 const tools=[...area.screens,...area.more].filter(([id])=>canAccess(id));
 if(compact)return <nav className="sheet-related" aria-label="Outras telas de vendas">{tools.filter(([id])=>id!==screen).map(([id,label])=><button type="button" key={id} onClick={()=>onNavigate(id)}>{label}</button>)}</nav>;
 return <nav className="operations-context operations-sales-tabs" aria-label={area.title}>{tools.length>0&&<>{tools.map(([id,label])=><button type="button" key={id} aria-current={id===screen?'page':undefined} onClick={()=>onNavigate(id)}>{label}</button>)}</>}</nav>;
}
