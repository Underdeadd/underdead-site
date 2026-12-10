// Confere e limpa tudo o que vem do produtos.json antes de aparecer na tela.
window.limparLoja = d => {
  const obj = d && typeof d === 'object' ? d : {};
  const txt = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const usados = new Set();
  const produtos = (Array.isArray(obj.produtos) ? obj.produtos : []).slice(0, 500).map((p, n) => {
    if (!p || typeof p !== 'object') return null;
    const nome = txt(p.nome, 80);
    if (!nome) return null;
    let id = /^[\w-]{1,40}$/.test(p.id) ? p.id : 'p' + n;
    while (usados.has(id)) id += 'x';
    usados.add(id);
    return {
      id, nome,
      categoria: txt(p.categoria, 30),
      preco: typeof p.preco === 'number' && p.preco > 0 && p.preco < 1e6 ? p.preco : null,
      tamanhos: [...new Set((Array.isArray(p.tamanhos) ? p.tamanhos : []).map(t => txt(t, 12)).filter(Boolean))].slice(0, 20),
      foto: /^fotos\/[\w-]{1,80}\.(jpe?g|png|webp)$/i.test(p.foto) ? p.foto : '',
      esgotado: p.esgotado === true,
    };
  }).filter(Boolean);
  let whatsapp = txt(obj.whatsapp, 30).replace(/\D/g, '');
  if (whatsapp.length === 10 || whatsapp.length === 11) whatsapp = '55' + whatsapp;
  if (whatsapp.length < 12 || whatsapp.length > 15) whatsapp = '';
  const instagram = txt(obj.instagram, 40).replace(/^@/, '');
  return { aberta: obj.aberta === true, whatsapp, instagram: /^[\w.]{1,30}$/.test(instagram) ? instagram : '', produtos };
};