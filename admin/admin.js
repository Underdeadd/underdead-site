// Como o login funciona: a chave do GitHub fica neste aparelho, cifrada com a senha
// (PBKDF2 + AES-GCM). A senha nunca é gravada nem enviada. Quem não tem a chave não
// consegue publicar, mesmo lendo este arquivo: quem confere a permissão é o GitHub.
(() => {
  'use strict';
  const REPO = 'Underdeadd/underdead-site';
  const COFRE = 'ud-cofre';
  const VOLTAS = 600000;
  const OCIOSO = 20 * 60 * 1000;

  const $ = id => document.getElementById(id);
  const bloquear = t => { $('bloqueio').textContent = t; $('bloqueio').hidden = false; };
  if (window.top !== window.self) return bloquear('Abra esta página direto no navegador.');
  if (!window.isSecureContext) return bloquear('Conexão sem segurança. Abra pelo endereço que começa com https://');

  const novo = (tag, props = {}, ...filhos) => {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...filhos);
    return el;
  };
  const erroEm = (id, t) => { $(id).textContent = t; $(id).hidden = !t; };
  const espera = ms => new Promise(r => setTimeout(r, ms));

  // ---------- cofre ----------
  const b64 = bytes => { let s = ''; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b); return btoa(s); };
  const deB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const utf8 = s => new TextEncoder().encode(s);
  const nomeDe = s => s.trim().toLowerCase();

  async function chaveDaSenha(senha, sal) {
    const base = await crypto.subtle.importKey('raw', utf8(senha.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: VOLTAS }, base,
      { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function trancar(usuario, senha, segredo) {
    const sal = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const k = await chaveDaSenha(senha, sal);
    const dado = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(nomeDe(usuario)) }, k, utf8(segredo));
    localStorage.setItem(COFRE, JSON.stringify({ sal: b64(sal), iv: b64(iv), dado: b64(dado) }));
  }
  async function destrancar(usuario, senha) {
    const c = JSON.parse(localStorage.getItem(COFRE));
    const k = await chaveDaSenha(senha, deB64(c.sal));
    const r = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(c.iv), additionalData: utf8(nomeDe(usuario)) }, k, deB64(c.dado));
    return new TextDecoder().decode(r);
  }

  // ---------- GitHub ----------
  let token = '';
  async function github(caminho, opcoes = {}) {
    let r;
    try {
      r = await fetch('https://api.github.com/repos/' + REPO + caminho, {
        ...opcoes, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token, 'X-GitHub-Api-Version': '2022-11-28' },
      });
    } catch { throw new Error('Sem conexão com o GitHub. Confira a internet e tente de novo.'); }
    if (r.ok) return r.json();
    const e = new Error({
      401: 'A chave do GitHub venceu ou foi cancelada. Saia e use “Esqueci a senha” para cadastrar uma nova.',
      403: 'A chave do GitHub não tem permissão. Ela precisa de Contents: Read and write neste repositório.',
      404: 'O GitHub não encontrou o repositório ou o arquivo com esta chave.',
      409: 'O site foi alterado em outro lugar. Saia, entre de novo e refaça a alteração.',
      422: 'O GitHub recusou a gravação. Saia, entre de novo e tente outra vez.',
    }[r.status] || 'O GitHub respondeu com erro ' + r.status + '. Tente de novo em alguns minutos.');
    e.status = r.status;
    throw e;
  }
  const gravar = (arquivo, conteudo, recado, sha) => github('/contents/' + arquivo, {
    method: 'PUT', body: JSON.stringify({ message: recado, content: conteudo, branch: 'main', ...(sha ? { sha } : {}) }),
  });

  // ---------- telas ----------
  function mostrar(tela) {
    for (const t of ['telaEntrar', 'telaCriar', 'telaPainel']) $(t).hidden = t !== tela;
  }
  let mudou = false;
  function encerrar() { mudou = false; token = ''; location.reload(); }

  let erros = 0;
  $('formEntrar').onsubmit = async e => {
    e.preventDefault();
    const b = e.submitter || $('formEntrar').querySelector('.botao');
    b.disabled = true; b.textContent = 'Entrando…';
    erroEm('erroEntrar', '');
    try {
      await espera(Math.min(30000, erros ? 1000 * 2 ** erros : 0));
      try { token = await destrancar($('usuario').value, $('senha').value); }
      catch { erros++; throw new Error('Usuário ou senha incorretos.'); }
      await abrirPainel();
    } catch (x) { token = ''; erroEm('erroEntrar', x.message); }
    finally { $('senha').value = ''; b.disabled = false; b.textContent = 'Entrar'; }
  };
  $('esqueci').onclick = () => {
    if (!confirm('Isso apaga o acesso deste aparelho. Você vai criar uma senha nova e precisará de uma chave do GitHub. Os produtos não são apagados. Continuar?')) return;
    localStorage.removeItem(COFRE);
    location.reload();
  };
  $('formCriar').onsubmit = async e => {
    e.preventDefault();
    const usuario = $('novoUsuario').value, senha = $('novaSenha').value, chave = $('chave').value.trim();
    erroEm('erroCriar', '');
    if (senha.length < 12) return erroEm('erroCriar', 'Use uma senha com 12 caracteres ou mais.');
    if (nomeDe(usuario) && senha.toLowerCase().includes(nomeDe(usuario))) return erroEm('erroCriar', 'A senha não pode conter o nome de usuário.');
    if (senha !== $('repete').value) return erroEm('erroCriar', 'As duas senhas estão diferentes.');
    if (!/^github_pat_\w{20,}$/.test(chave)) return erroEm('erroCriar', 'A chave precisa ser do tipo “fine-grained”, que começa com github_pat_.');
    const b = $('formCriar').querySelector('.botao');
    b.disabled = true; b.textContent = 'Conferindo…';
    try {
      token = chave;
      const repo = await github('');
      if (!repo.permissions || !repo.permissions.push) throw new Error('Esta chave não pode alterar o site. Crie uma na conta Underdeadd.');
      await abrirPainel();
      await trancar(usuario, senha, chave);
      $('formCriar').reset();
    } catch (x) { token = ''; mostrar('telaCriar'); erroEm('erroCriar', x.message); }
    finally { b.disabled = false; b.textContent = 'Criar acesso'; }
  };
  $('sair').onclick = () => { if (!mudou || confirm('Há alterações não publicadas. Sair mesmo assim?')) encerrar(); };
  window.addEventListener('beforeunload', e => { if (mudou) e.preventDefault(); });

  let ultimo = Date.now();
  for (const ev of ['pointerdown', 'keydown', 'input']) window.addEventListener(ev, () => { ultimo = Date.now(); });
  // confere pelo relógio: funciona mesmo se o aparelho dormir
  const conferir = () => { if (token && Date.now() - ultimo > OCIOSO) encerrar(); };
  setInterval(conferir, 15000);
  document.addEventListener('visibilitychange', conferir);

  // ---------- painel ----------
  let loja, sha, atual = null, fotoNova = null;
  const fotos = new Map(); // caminho -> { base64, url, enviada }
  const reais = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const sujar = () => { mudou = true; $('publicar').disabled = false; };
  const avisar = t => { $('aviso').textContent = t; $('aviso').hidden = !t; };
  const srcFoto = f => (fotos.has(f) ? fotos.get(f).url : '../' + f);

  async function abrirPainel() {
    let bruto = {};
    sha = undefined;
    try {
      const r = await github('/contents/produtos.json?ref=main');
      sha = r.sha;
      bruto = JSON.parse(new TextDecoder().decode(deB64(r.content.replace(/\s/g, ''))));
    } catch (x) {
      if (x instanceof SyntaxError) throw new Error('O arquivo produtos.json está com erro. Corrija no GitHub antes de entrar.');
      if (x.status !== 404) throw x;
    }
    loja = window.limparLoja(bruto);
    $('whatsapp').value = loja.whatsapp;
    $('instagram').value = loja.instagram;
    ultimo = Date.now();
    listar();
    mostrar('telaPainel');
  }
  function listar() {
    $('semProdutos').hidden = loja.produtos.length > 0;
    $('lista').replaceChildren(...loja.produtos.map(p => {
      const detalhe = [p.preco ? reais(p.preco) : 'Sob consulta', p.categoria, p.esgotado ? 'Esgotado' : ''].filter(Boolean).join(', ');
      const b = novo('button', { className: 'simples', type: 'button', textContent: 'Editar', onclick: () => editar(p) });
      b.setAttribute('aria-label', 'Editar ' + p.nome);
      return novo('li', {},
        p.foto ? novo('img', { className: 'mini', src: srcFoto(p.foto), alt: '' }) : novo('div', { className: 'mini' }),
        novo('div', {}, novo('strong', { textContent: p.nome }), novo('small', { textContent: detalhe })), b);
    }));
    $('categorias').replaceChildren(...[...new Set(loja.produtos.map(p => p.categoria).filter(Boolean))].map(c => novo('option', { value: c })));
  }
  $('whatsapp').oninput = $('instagram').oninput = sujar;

  function editar(p) {
    atual = p; fotoNova = null;
    $('formProduto').reset();
    erroEm('erroProduto', '');
    $('tituloEditor').textContent = p ? 'Editar produto' : 'Novo produto';
    $('excluir').hidden = !p;
    $('pMostra').hidden = !(p && p.foto);
    if (p) {
      $('pNome').value = p.nome;
      $('pCategoria').value = p.categoria;
      $('pPreco').value = p.preco ? p.preco.toFixed(2).replace('.', ',') : '';
      $('pTamanhos').value = p.tamanhos.join(', ');
      $('pEsgotado').checked = p.esgotado;
      if (p.foto) $('pMostra').src = srcFoto(p.foto);
    }
    $('editor').showModal();
  }
  $('novo').onclick = () => editar(null);
  $('cancelar').onclick = () => $('editor').close();

  // Redesenha a foto: reduz o tamanho e elimina dados escondidos, como a localização.
  async function prepararFoto(arquivo) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(arquivo.type)) throw new Error('Use uma foto JPG, PNG ou WebP.');
    if (arquivo.size > 25e6) throw new Error('A foto passa de 25 MB. Escolha uma menor.');
    let img;
    try { img = await createImageBitmap(arquivo); } catch { throw new Error('Não foi possível abrir esta foto. Tente outra.'); }
    const k = Math.min(1, 1400 / Math.max(img.width, img.height));
    const c = novo('canvas', { width: Math.max(1, Math.round(img.width * k)), height: Math.max(1, Math.round(img.height * k)) });
    const g = c.getContext('2d');
    g.fillStyle = '#EBE2D3';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.84));
    const nome = [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');
    return { caminho: 'fotos/' + nome + '.jpg', base64: b64(await blob.arrayBuffer()), url: URL.createObjectURL(blob), enviada: false };
  }
  let preparo = Promise.resolve();
  $('pFoto').onchange = () => {
    const f = $('pFoto').files[0];
    fotoNova = null;
    erroEm('erroProduto', '');
    if (!f) return;
    preparo = (async () => {
      try {
        const pronta = await prepararFoto(f);
        if ($('pFoto').files[0] !== f) return;
        fotoNova = pronta;
        $('pMostra').src = fotoNova.url;
        $('pMostra').hidden = false;
      } catch (x) { $('pFoto').value = ''; erroEm('erroProduto', x.message); }
    })();
  };

  function lerPreco(t) {
    t = t.replace(/R\$|\s/g, '');
    if (!t) return null;
    if (/^\d{1,3}(\.\d{3})*(,\d{1,2})?$/.test(t) || /^\d+(,\d{1,2})?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
    else if (!/^\d+\.\d{1,2}$/.test(t)) return NaN;
    return Number(t) || null;
  }
  $('formProduto').onsubmit = async e => {
    e.preventDefault();
    const tinhaFoto = $('pFoto').files.length > 0;
    await preparo;
    if (tinhaFoto && !fotoNova) return; // o erro da foto já está na tela
    const preco = lerPreco($('pPreco').value);
    if (Number.isNaN(preco)) return erroEm('erroProduto', 'Escreva o preço assim: 89,90. Deixe vazio para “sob consulta”.');
    if (!$('pNome').value.trim()) return erroEm('erroProduto', 'Escreva o nome do produto.');
    const p = {
      id: atual ? atual.id : crypto.randomUUID(),
      nome: $('pNome').value, categoria: $('pCategoria').value, preco,
      tamanhos: $('pTamanhos').value.split(','), esgotado: $('pEsgotado').checked,
      foto: fotoNova ? fotoNova.caminho : (atual ? atual.foto : ''),
    };
    if (fotoNova) fotos.set(fotoNova.caminho, fotoNova);
    const lista = atual ? loja.produtos.map(x => (x === atual ? p : x)) : [...loja.produtos, p];
    loja = window.limparLoja({ ...loja, produtos: lista });
    sujar(); listar();
    avisar('Alterações salvas só nesta tela. Toque em Publicar para colocar no site.');
    $('editor').close();
  };
  $('excluir').onclick = () => {
    if (!confirm('Excluir “' + atual.nome + '” da vitrine?')) return;
    loja.produtos = loja.produtos.filter(x => x !== atual);
    sujar(); listar();
    avisar('Produto retirado só nesta tela. Toque em Publicar para tirar do site.');
    $('editor').close();
  };

  $('publicar').onclick = async () => {
    const limpa = window.limparLoja({ ...loja, whatsapp: $('whatsapp').value, instagram: $('instagram').value });
    if ($('whatsapp').value.trim() && !limpa.whatsapp) return avisar('O WhatsApp parece incompleto. Use DDD e número, como 11 91234-5678.');
    if ($('instagram').value.trim() && !limpa.instagram) return avisar('Escreva só o usuário do Instagram, sem o link.');
    const tela = $('telaPainel');
    tela.inert = true;
    $('publicar').textContent = 'Publicando…';
    try {
      for (const p of limpa.produtos) {
        const f = fotos.get(p.foto);
        if (f && !f.enviada) { await gravar(p.foto, f.base64, 'Adiciona foto'); f.enviada = true; }
      }
      const r = await gravar('produtos.json', b64(utf8(JSON.stringify(limpa, null, 2) + '\n')), 'Atualiza a vitrine', sha);
      sha = r.content.sha;
      loja = limpa;
      mudou = false;
      listar();
      avisar('Publicado. O site atualiza em um ou dois minutos.');
    } catch (x) { avisar(x.message); }
    finally {
      tela.inert = false;
      $('publicar').textContent = 'Publicar';
      $('publicar').disabled = !mudou;
      ultimo = Date.now();
    }
  };

  mostrar(localStorage.getItem(COFRE) ? 'telaEntrar' : 'telaCriar');
})();
