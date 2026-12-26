import React, { useEffect, useRef, useState } from 'react';
import './whatsapp-inbox.css';
import { sectorLabels } from '../../../supabase/functions/order-communications/attendance.mjs';
const states = {
  PENDENTE: 'Pendente',
  EM_ATENDIMENTO: 'Em atendimento',
  AGUARDANDO_CLIENTE: 'Aguardando cliente',
  RESOLVIDA: 'Resolvida',
};
const filters = {
  TODAS: 'Todas',
  NAO_LIDAS: 'Não lidas',
  ...states,
  CLIENTES: 'Clientes',
  MOTORISTAS: 'Motoristas',
  FORNECEDORES: 'Fornecedores',
  DESCONHECIDOS: 'Novos contatos',
};
import { prepareWhatsappMedia } from './whatsapp-media.mjs';
export async function inboxCall(client, action, body = {}) {
  const response = await client.functions.invoke('order-communications', { body: { action, ...body } });
  if (response.error) {
    let message = 'Não foi possível acessar a central. Confira a sessão e tente atualizar.';
    try {
      message = (await response.error.context.clone().json()).error || message;
    } catch {}
    throw Error(message);
  }
  if (response.data?.error) throw Error(response.data.error);
  return response.data;
}
export default function WhatsappInbox({ client, onUnread }) {
  const [threads, setThreads] = useState([]),
    [total, setTotal] = useState(0),
    [query, setQuery] = useState(''),
    [filter, setFilter] = useState('TODAS'),
    [selected, setSelected] = useState(null),
    [messages, setMessages] = useState([]),
    [text, setText] = useState(''),
    [note, setNote] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [canReply, setCanReply] = useState(false),
    [linkType, setLinkType] = useState('carga'),
    [linkId, setLinkId] = useState(''),
    [options, setOptions] = useState([]);
  const [canManage, setManage] = useState(false),
    [canOperate, setOperate] = useState(false),
    [agents, setAgents] = useState(null),
    [agent, setAgent] = useState(''),
    [unread, setUnread] = useState(0),
    [offset, setOffset] = useState(0),
    [syncError, setSyncError] = useState(''),
    [loaded, setLoaded] = useState(false);
  const logRef = useRef(null);
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.at(-1)?.id]);
  const [preview, setPreview] = useState(null),
    closePreview = useRef(null);
  useEffect(() => {
    if (!preview) return;
    const previous = document.activeElement;
    closePreview.current?.focus();
    const key = (e) => {
      if (e.key === 'Escape') setPreview(null);
    };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      URL.revokeObjectURL(preview.url);
      previous?.focus?.();
    };
  }, [preview]);
  const version = useRef(0),
    selectedRef = useRef(null),
    command = useRef(null),
    sending = useRef(false),
    listVersion = useRef(0);
  async function refresh() {
    const seq = ++listVersion.current;
    const data = await inboxCall(client, 'INBOX_LIST', { query, filter, offset });
    if (seq !== listVersion.current) return;
    if (offset && offset >= data.total) {
      setOffset(0);
      return;
    }
    setSyncError('');
    setUnread(data.unread || 0);
    setThreads(data.threads);
    setTotal(data.total);
    onUnread?.(data.unread);
  }
  async function load(id, mark = false) {
    const seq = ++version.current;
    const data = await inboxCall(client, 'INBOX_MESSAGES', { threadId: id });
    if (seq !== version.current || selectedRef.current !== id) return;
    setMessages(data.messages);
    setLoaded(true);
    setManage(!!data.canManage);
    setOperate(data.canOperate !== false);
    setCanReply(data.canReply);
    setSelected(data.thread);
    if (mark) {
      await inboxCall(client, 'INBOX_UPDATE', { threadId: id, markRead: true });
      await refresh();
    }
  }
  async function sync() {
    await refresh();
    if (selectedRef.current) await load(selectedRef.current);
  }
  useEffect(() => {
    let active = true;
    const report = () => {
      if (active) setSyncError('Falha na atualização. Verifique a conexão e toque em Atualizar.');
    };
    const first = setTimeout(() => refresh().catch(report), query ? 350 : 0);
    const timer = setInterval(() => {
      if (!document.hidden && !sending.current) sync().catch(report);
    }, 30000);
    return () => {
      active = false;
      listVersion.current++;
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [query, filter, offset]);
  useEffect(
    () => () => {
      version.current++;
      selectedRef.current = null;
    },
    [],
  );
  useEffect(() => {
    let active = true;
    setOptions([]);
    setLinkId('');
    if (selected?.id)
      inboxCall(client, 'INBOX_OPTIONS', { type: linkType })
        .then((data) => {
          if (active) setOptions(data.options || []);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [selected?.id, linkType]);
  async function run(work) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(e.message);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  async function update(body) {
    await inboxCall(client, 'INBOX_UPDATE', { threadId: selected.id, ...body });
    await load(selected.id);
    await refresh();
  }
  async function media(message, open = false) {
    const file = await inboxCall(client, 'INBOX_MEDIA', { threadId: selected.id, messageId: message.id });
    const prepared = prepareWhatsappMedia(file);
    const url = URL.createObjectURL(prepared.blob);
    if (open && prepared.previewable) {
      setPreview({ ...prepared, url });
      return;
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = prepared.filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function reply(kind) {
    const bodyText = kind === 'REPLY' ? text : '';
    const key = JSON.stringify([selected.id, kind, bodyText]);
    if (command.current?.key !== key) command.current = { key, id: crypto.randomUUID() };
    const out = await inboxCall(client, 'INBOX_REPLY', {
      threadId: selected.id,
      kind,
      text: bodyText,
      commandId: command.current.id,
    });
    if (['SENT', 'DELIVERED', 'READ'].includes(out.message.state)) {
      if (kind === 'REPLY') setText('');
      command.current = null;
    } else setError('Resposta ' + out.message.state + '. Confira o resultado antes de reenviar.');
    await load(selected.id);
    await refresh();
  }
  return (
    <section className="wa-central">
      <div className="wa-heading">
        <h1>Atendimento WhatsApp</h1>
        <strong>{unread} não lidas</strong>
      </div>
      {syncError && <p role="alert">{syncError}</p>}
      {error && <p role="alert">{error}</p>}
      {preview && (
        <div className="wa-media-overlay">
          <section role="dialog" aria-modal="true" aria-label="Visualizar anexo" className="wa-media-preview">
            <header>
              <strong>{preview.filename}</strong>
              <a href={preview.url} download={preview.filename}>
                Baixar arquivo
              </a>
              <button ref={closePreview} onClick={() => setPreview(null)}>
                FECHAR ANEXO
              </button>
            </header>
            {preview.mime === 'application/pdf' ? (
              <iframe title="PDF recebido" src={preview.url} />
            ) : (
              <img alt="Imagem recebida no WhatsApp" src={preview.url} />
            )}
          </section>
        </div>
      )}
      <div className="wa-toolbar">
        <label>
          Pesquisar
          <input
            type="search"
            value={query}
            placeholder="Nome, telefone ou mensagem"
            onChange={(e) => {
              setOffset(0);
              setQuery(e.target.value);
            }}
          />
        </label>
        <label>
          Caixa
          <select
            value={filter}
            onChange={(e) => {
              setOffset(0);
              setFilter(e.target.value);
            }}
          >
            {Object.entries(filters).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button disabled={busy} onClick={() => run(sync)}>
          ATUALIZAR
        </button>
      </div>
      <div className="wa-layout">
        <aside aria-label="Conversas">
          <p>{total} conversa(s)</p>
          {total > 100 && (
            <div className="wa-toolbar">
              <button disabled={busy || !offset} onClick={() => setOffset(offset - 100)}>
                Anterior
              </button>
              <span>
                {offset / 100 + 1} de {Math.ceil(total / 100)}
              </span>
              <button disabled={busy || offset + 100 >= total} onClick={() => setOffset(offset + 100)}>
                Próxima
              </button>
            </div>
          )}
          {threads.length === 0 && <p>Nenhuma conversa nesta seleção.</p>}
          {threads.map((thread) => (
            <button
              key={thread.id}
              disabled={busy}
              className={thread.id === selected?.id ? 'wa-selected' : ''}
              onClick={() =>
                run(async () => {
                  selectedRef.current = thread.id;
                  setCanReply(false);
                  setLoaded(false);
                  setManage(false);
                  setOperate(false);
                  setNote('');
                  setAgents(null);
                  setAgent('');
                  setOptions([]);
                  setLinkId('');
                  setSelected(thread);
                  setMessages([]);
                  setText('');
                  command.current = null;
                  await load(thread.id, true);
                })
              }
            >
              <strong>
                {thread.name || thread.phone} {thread.unread > 0 && '(' + thread.unread + ')'}
              </strong>
              <span>{thread.preview}</span>
              <small>
                {sectorLabels[thread.sector] || 'Sem setor'} · {states[thread.state] || thread.state} ·{' '}
                {thread.phone}
              </small>
            </button>
          ))}
        </aside>
        <article aria-label="Atendimento">
          {!selected ? (
            <p>Selecione uma conversa.</p>
          ) : (
            <>
              <h2>{selected.name || selected.phone}</h2>
              <p>
                {selected.phone} · {states[selected.state] || selected.state} ·{' '}
                {selected.assignedTo
                  ? 'Atendente: ' + (selected.assignedName || 'OPERADOR')
                  : 'Sem atendente'}
              </p>
              <div className="wa-toolbar">
                <label>
                  Setor
                  <select
                    value={selected.sector || ''}
                    disabled={busy || !canOperate}
                    onChange={(e) => {
                      const sector = e.target.value;
                      run(() => update({ sector }));
                    }}
                  >
                    <option disabled value="">
                      Sem setor
                    </option>
                    {Object.entries(sectorLabels).map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <button disabled={busy || !canOperate} onClick={() => run(() => update({ claim: true }))}>
                  ASSUMIR ATENDIMENTO
                </button>
                <button
                  disabled={busy || !canOperate}
                  onClick={() =>
                    run(() => update({ state: selected.state === 'RESOLVIDA' ? 'PENDENTE' : 'RESOLVIDA' }))
                  }
                >
                  {selected.state === 'RESOLVIDA' ? 'REABRIR' : 'MARCAR RESOLVIDA'}
                </button>
              </div>
              {canManage && (
                <div className="wa-toolbar">
                  {agents === null ? (
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          const result = await inboxCall(client, 'INBOX_AGENTS');
                          setAgents(result.agents);
                        })
                      }
                    >
                      Transferir atendimento
                    </button>
                  ) : (
                    <>
                      <label>
                        Responsável
                        <select value={agent} disabled={busy} onChange={(e) => setAgent(e.target.value)}>
                          <option value="">Selecione o atendente</option>
                          {agents
                            .filter((a) => a.id !== selected.assignedTo)
                            .map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name}
                              </option>
                            ))}
                        </select>
                      </label>
                      <button
                        disabled={busy || !agent}
                        onClick={() =>
                          run(async () => {
                            await update({ transferTo: agent });
                            setAgents(null);
                            setAgent('');
                          })
                        }
                      >
                        Confirmar transferência
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => {
                          setAgent('');
                          setAgents(null);
                        }}
                      >
                        Cancelar
                      </button>
                    </>
                  )}
                </div>
              )}
              <div ref={logRef} className="wa-messages" role="log" aria-live="polite">
                {messages.map((message) => (
                  <div key={message.id} className={'wa-message wa-' + message.direction}>
                    <small>
                      {message.direction === 'NOTE'
                        ? 'NOTA INTERNA'
                        : message.direction === 'IN'
                          ? 'RECEBIDA'
                          : 'ENVIADA'}{' '}
                      · {new Date(message.at).toLocaleString('pt-BR')} · {message.state}
                    </small>
                    <p>{message.text || '[' + message.type + ']'}</p>
                    {message.rating && <p>Avaliação do cliente · {message.rating.score}/5</p>}
                    {message.mediaId && (
                      <div>
                        {(message.type === 'image' || message.mime === 'application/pdf') && (
                          <button disabled={busy} onClick={() => run(() => media(message, true))}>
                            ABRIR {message.type === 'image' ? 'IMAGEM' : 'PDF'}
                          </button>
                        )}
                        <button disabled={busy} onClick={() => run(() => media(message))}>
                          BAIXAR {message.filename || message.type}
                        </button>
                      </div>
                    )}
                    {message.unsupported && <p>Tipo não suportado. Consulte o aplicativo oficial.</p>}
                  </div>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  run(() => reply('REPLY'));
                }}
              >
                <label>
                  Resposta ao contato
                  <textarea
                    value={text}
                    maxLength={4096}
                    key={busy || !canReply ? "locked" : "reply"}
                    disabled={busy || !canReply}
                    onChange={(e) => setText(e.target.value)}
                  />
                </label>
                <button disabled={busy || !canReply || !text.trim()}>ENVIAR RESPOSTA</button>{' '}
                {canReply && (
                  <div className="wa-toolbar">
                    {[
                      ['WELCOME', 'Enviar menu de setores', 'Enviar a saudação e o menu de setores para '],
                      [
                        'CLOSE',
                        'Encerrar e pedir avaliação',
                        'Encerrar e enviar o pedido de avaliação para ',
                      ],
                    ].map(([kind, label, prompt]) => (
                      <button
                        key={kind}
                        type="button"
                        disabled={busy || !!text.trim()}
                        onClick={() => {
                          if (window.confirm(prompt + selected.phone + '?')) run(() => reply(kind));
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                {loaded && !canOperate && (
                  <p>Atendimento de outro usuário. Solicite transferência à administração.</p>
                )}
                {loaded && canOperate && !canReply && (
                  <p>
                    A janela de atendimento está encerrada. Envie um modelo aprovado pelo fluxo de documentos.
                  </p>
                )}
              </form>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  run(async () => {
                    await update({ note });
                    setNote('');
                  });
                }}
              >
                <label>
                  Nota interna
                  <textarea
                    value={note}
                    maxLength={4000}
                    key={busy || !loaded ? "locked" : "note"}
                    disabled={busy || !loaded}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </label>
                <button disabled={busy || !loaded || !note.trim()}>SALVAR NOTA INTERNA</button>
              </form>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  run(async () => {
                    await update({ link: { type: linkType, id: linkId } });
                    setLinkId('');
                  });
                }}
              >
                <label>
                  Vincular a
                  <select value={linkType} onChange={(e) => setLinkType(e.target.value)}>
                    {['carga', 'venda', 'compra', 'orcamento', 'cliente', 'motorista', 'fornecedor'].map(
                      (type) => (
                        <option key={type}>{type}</option>
                      ),
                    )}
                  </select>
                </label>
                <label>
                  Registro
                  <select value={linkId} onChange={(e) => setLinkId(e.target.value)}>
                    <option value="">Selecione o registro</option>
                    {options.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <button disabled={busy || !loaded || !linkId}>VINCULAR REGISTRO</button>
              </form>
              <p>
                Vínculos: {(selected.links || []).map((l) => l.type + ': ' + l.id).join(' · ') || 'Nenhum'}
              </p>
            </>
          )}
        </article>
      </div>
    </section>
  );
}
