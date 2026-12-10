(async () => {
  const $ = id => document.getElementById(id);
  const novo = (tag, props = {}, ...filhos) => {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...filhos);
    return el;
  };
  const reais = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const preco = p => p.preco ? reais(p.preco) : 'Preço sob consulta';

  // o arame se estica quando aparece na tela
  // observa o elemento pai: o arame começa recortado e não contaria como visível
  document.querySelectorAll('.arame').forEach(a => {
    const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { a.classList.add('visto'); o.disconnect(); } });
    o.observe(a.parentElement);
  });

  $('abrir').onclick = () => $('pedido').showModal();
  $('fechar').onclick = () => $('pedido').close();
  $('pedido').onclick = e => { if (e.target === $('pedido')) $('pedido').close(); };

  let loja;
  try {
    const r = await fetch('produtos.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error();
    loja = window.limparLoja(await r.json());
  } catch {
    $('recado').textContent = 'Não foi possível carregar os produtos. Atualize a página para tentar de novo.';
    $('recado').hidden = false;
    $('vitrine').hidden = false;
    return;
  }
  const link = texto => 'https://wa.me/' + loja.whatsapp + '?text=' + encodeURIComponent(texto);
  const produtoDe = i => loja.produtos.find(p => p.id === i.id);

  // ---------- tela de bloqueio ----------
  // Enquanto a loja está fechada, só quem faz login neste navegador passa daqui.
  if (!loja.aberta && !window.cofre.verLoja()) await new Promise(liberar => {
    $('tranca').hidden = false;
    $('mostrarLogin').onclick = () => {
      $('mostrarLogin').hidden = true;
      if (!window.cofre.existe()) { $('semAcesso').hidden = false; return; }
      $('formTranca').hidden = false;
      $('tUsuario').focus();
    };
    let erros = 0;
    $('formTranca').onsubmit = async e => {
      e.preventDefault();
      const b = $('formTranca').querySelector('.botao');
      b.disabled = true; b.textContent = 'Entrando…';
      $('tErro').hidden = true;
      try {
        await new Promise(r => setTimeout(r, erros ? Math.min(30000, 1000 * 2 ** erros) : 0));
        await window.cofre.destrancar($('tUsuario').value, $('tSenha').value);
        window.cofre.liberarLoja();
        $('tranca').hidden = true;
        liberar();
      } catch {
        erros++;
        $('tErro').textContent = 'Usuário ou senha incorretos.';
        $('tErro').hidden = false;
      } finally { $('tSenha').value = ''; b.disabled = false; b.textContent = 'Entrar'; }
    };
  });
  for (const id of ['topo', 'vitrine', 'rodape']) $(id).hidden = false;
  if (!loja.aberta) {
    $('previa').hidden = false;
    $('bloquear').onclick = () => { window.cofre.bloquearLoja(); location.reload(); };
  }

  // ---------- pedido ----------
  const CHAVE = 'underdead-pedido';
  let itens = [];
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE));
    if (Array.isArray(salvo)) itens = salvo.filter(i => {
      const p = i && produtoDe(i);
      return p && !p.esgotado && Number.isInteger(i.qtd) && i.qtd > 0 && i.qtd < 100 &&
        (p.tamanhos.length ? p.tamanhos.includes(i.tam) : !i.tam);
    }).map(({ id, tam, qtd }) => ({ id, tam, qtd }));
  } catch {}

  function totalTexto() {
    const soma = itens.reduce((s, i) => s + (produtoDe(i).preco || 0) * i.qtd, 0);
    if (itens.every(i => produtoDe(i).preco)) return reais(soma);
    return soma ? reais(soma) + ' + itens sob consulta' : 'Sob consulta';
  }
  function mensagem() {
    const linhas = itens.map(i => {
      const p = produtoDe(i);
      return `• ${i.qtd}x ${p.nome}${i.tam ? ` (tam. ${i.tam})` : ''}: ${preco(p)}${p.preco && i.qtd > 1 ? ' cada' : ''}`;
    });
    return ['Olá, Underdead! Quero fazer este pedido:', '', ...linhas, '', 'Total: ' + totalTexto()].join('\n');
  }
  function mudar(item, delta) {
    item.qtd = Math.min(99, item.qtd + delta);
    itens = itens.filter(i => i.qtd > 0);
    atualizar();
  }
  function atualizar() {
    try { localStorage.setItem(CHAVE, JSON.stringify(itens)); } catch {}
    $('conta').textContent = String(itens.reduce((s, i) => s + i.qtd, 0));
    $('itens').replaceChildren(...itens.map(i => {
      const p = produtoDe(i);
      const btn = (t, rotulo, d) => {
        const b = novo('button', { type: 'button', textContent: t, onclick: () => mudar(i, d) });
        b.setAttribute('aria-label', rotulo + ' ' + p.nome);
        return b;
      };
      return novo('li', {},
        novo('div', {}, p.nome, novo('small', { textContent: (i.tam ? 'Tamanho ' + i.tam + ', ' : '') + preco(p) })),
        novo('div', { className: 'qtd' }, btn('−', 'Tirar um', -1), novo('output', { textContent: String(i.qtd) }), btn('+', 'Somar um', 1)));
    }));
    const vazio = !itens.length;
    $('vazio').hidden = !vazio;
    $('fim').hidden = vazio;
    $('enviar').hidden = vazio || !loja.whatsapp;
    $('semNumero').hidden = vazio || !!loja.whatsapp;
    if (!vazio) {
      $('total').textContent = totalTexto();
      if (loja.whatsapp) $('enviar').href = link(mensagem());
    }
  }

  // ---------- vitrine ----------
  function cartao(p, n) {
    const foto = novo('div', { className: 'foto' });
    const semFoto = () => novo('div', { className: 'ud' }, 'U', novo('br'), 'D');
    if (p.foto) {
      const img = novo('img', { src: p.foto, alt: p.nome, loading: 'lazy' });
      img.onerror = () => img.replaceWith(semFoto());
      foto.append(img);
    } else foto.append(semFoto());
    if (p.esgotado) foto.append(novo('span', { className: 'selo', textContent: 'Esgotado' }));

    const erro = novo('p', { className: 'erro', hidden: true, textContent: 'Escolha um tamanho.' });
    erro.setAttribute('role', 'alert');
    const el = novo('article', { className: 'produto' + (p.esgotado ? ' fora' : '') }, foto,
      novo('h3', { textContent: p.nome }), novo('p', { className: 'preco', textContent: preco(p) }));
    if (p.tamanhos.length) {
      el.append(novo('fieldset', { className: 'tamanhos', disabled: p.esgotado },
        novo('legend', { textContent: 'Tamanho' }),
        ...p.tamanhos.map(t => novo('label', {},
          novo('input', { type: 'radio', name: 'tam' + n, value: t, onchange: () => { erro.hidden = true; } }),
          novo('span', { textContent: t })))));
    }
    const botao = novo('button', { className: 'botao', type: 'button', disabled: p.esgotado,
      textContent: p.esgotado ? 'Esgotado' : 'Adicionar ao pedido' });
    botao.onclick = () => {
      const tam = el.querySelector('input:checked')?.value || '';
      if (p.tamanhos.length && !tam) { erro.hidden = false; return; }
      const igual = itens.find(i => i.id === p.id && i.tam === tam);
      if (igual) igual.qtd = Math.min(99, igual.qtd + 1); else itens.push({ id: p.id, tam, qtd: 1 });
      atualizar();
      $('pedido').showModal();
    };
    el.append(erro, botao);
    return el;
  }
  function mostrar(cat) {
    $('grade').replaceChildren(...loja.produtos.map((p, n) => [p, n])
      .filter(([p]) => !cat || p.categoria === cat).map(([p, n]) => cartao(p, n)));
    for (const b of $('filtros').children) b.setAttribute('aria-pressed', String(b.value === cat));
  }
  const cats = [...new Set(loja.produtos.map(p => p.categoria).filter(Boolean))];
  if (cats.length > 1) $('filtros').append(...['', ...cats].map(c =>
    novo('button', { type: 'button', value: c, textContent: c || 'Todos', onclick: () => mostrar(c) })));
  mostrar('');
  $('recado').hidden = loja.produtos.length > 0;

  if (loja.whatsapp) $('links').append(novo('a', { href: link('Olá, Underdead!'), target: '_blank', rel: 'noopener noreferrer', textContent: 'WhatsApp' }));
  if (loja.instagram) $('links').append(novo('a', { href: 'https://instagram.com/' + loja.instagram, target: '_blank', rel: 'noopener noreferrer', textContent: 'Instagram' }));
  atualizar();
})();
