import {useState} from 'react';

const products = [
 {name:'Cimento CSN', source:'https://www.csn.com.br/homepage/cimentos/', image:'/prospeccao/csn.webp'},
 {name:'Cimento Tocantins / Votorantim', source:'https://www.votorantimcimentos.com.br/wp-content/uploads/2022/12/NOVO_GUIA_PRODUTOS_VC_V5.pdf', image:'/prospeccao/tocantins.webp'},
 {name:'Cimento CIPLAN', source:'https://www.ciplan.com.br/produtos/cimento-uso-geral/'},
 {name:'Cimento Campeão / Nacional', source:'https://cimentonacional.com.br/portal/', image:'/prospeccao/campeao.webp'},
 {name:'Argamassa CIPLAN AC I', source:'https://www.ciplan.com.br/produtos/argamassa-ceramica-interna-ac-i/'},
 {name:'Argamassa CIPLAN AC II', source:'https://www.ciplan.com.br/portfolio-ciplan/'},
 {name:'Argamassa CIPLAN AC III', source:'https://www.ciplan.com.br/portfolio-ciplan/'},
];

function CampaignProduct({name,source,image}){
 const [available,setAvailable]=useState(true);
 return <li className="commercial-campaign-product">
  <a href={source} target="_blank" rel="noreferrer">
   {image&&available&&<img src={image} alt="" onError={()=>setAvailable(false)}/>}
   <strong>{name}</strong>
  </a>
  <label>Quantidade em sacos<input type="number" min="1" step="1" inputMode="numeric" aria-label={'Quantidade em sacos de '+name}/></label>
 </li>;
}

export default function CommercialCampaign(){
 return <section className="commercial-form" aria-label="Prévia da campanha">
  <header><h3>Cotação de cimentos e argamassas</h3><p>Prévia para revisão · Segunda-feira às 9h, horário de Brasília · Disparos desativados</p></header>
  <p>A Forte Atacarejo tem mais de 25 anos de experiência. Fazemos entregas CIF com logística própria. As condições comerciais são definidas na cotação, sem exigência de pagamento antecipado antes da chegada da carga.</p>
  <p>Informe a quantidade desejada por produto e a cidade de entrega. Se possível, inclua o nome do responsável pelas compras, o e-mail do setor e o WhatsApp comercial atualizado.</p>
  <ul className="commercial-campaign-products">
   {products.map(product=><CampaignProduct key={product.name} {...product}/>)}
  </ul>
  <label>Cidade e UF de entrega<input maxLength={120}/></label>
  <p className="note">Campos de prévia. A campanha será liberada após homologação dos canais, exclusões, autorizações e descadastro.</p>
 </section>;
}
