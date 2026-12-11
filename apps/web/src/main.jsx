import {initMonitoring,reportScreenError,reactErrorOptions} from "./monitoring.js";
import {GESTAO_NAME,GESTAO_ICON} from "./gestao-brand.js";
import {startAccess} from "./access-standard.js";
import {supabase} from "./supabase.js";
import React from "react";import{createRoot}from"react-dom/client";import AuthGate from"./AuthGate.jsx";import"./styles.css";import"./App.css";import"./forte-ui.css";
document.title=GESTAO_NAME;
initMonitoring();
class ErrorBoundary extends React.Component{constructor(p){super(p);this.state={error:null}}static getDerivedStateFromError(error){return{error}}componentDidCatch(error,info){reportScreenError(error);console.error("FORTE-OP UI ERROR",error,info)}render(){if(this.state.error)return <div style={{padding:24,fontFamily:"Arial"}}><h2>{GESTAO_NAME} — ERRO DE TELA</h2><p>O módulo encontrou um erro e foi protegido para não deixar a tela totalmente branca.</p><pre style={{whiteSpace:"pre-wrap",background:"#f6f6f6",padding:12}}>{String(this.state.error?.message||this.state.error)}</pre><button onClick={()=>location.reload()}>RECARREGAR SISTEMA</button></div>;return this.props.children}}
// FORTE-OP usa um único acesso por CPF/senha; os códigos de permissão antigos são preservados.
if(supabase)startAccess({client:supabase,app:'vendas',allowOtherModules:true,purchasesAccess:new URLSearchParams(location.search).get('cadastro')==='1',title:GESTAO_NAME,icon:GESTAO_ICON,content:document.getElementById('root')}).ready.then(()=>{
 const root=createRoot(document.getElementById('root'),reactErrorOptions);
 root.render(<ErrorBoundary><AuthGate/></ErrorBoundary>);
});
else document.getElementById("root").textContent="Conexão não configurada. Contate o administrador.";

if ("serviceWorker" in navigator && import.meta.env.PROD) window.addEventListener("load",()=>navigator.serviceWorker.register("/sw.js").catch(console.error));


