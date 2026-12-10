// Cofre do login, usado pela tela de bloqueio e pelo admin.
// A chave do GitHub fica só neste aparelho, cifrada com a senha (PBKDF2 + AES-GCM).
// A senha nunca é gravada nem enviada.
window.cofre = (() => {
  'use strict';
  const COFRE = 'ud-cofre';
  const PREVIA = 'ud-previa';
  const VOLTAS = 600000;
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
  return {
    b64, deB64, utf8, nomeDe, trancar, destrancar,
    existe: () => localStorage.getItem(COFRE) !== null,
    apagar: () => localStorage.removeItem(COFRE),
    // quem fez login vê a loja fechada neste navegador por 12 horas
    verLoja: () => Number(localStorage.getItem(PREVIA)) > Date.now(),
    liberarLoja: () => localStorage.setItem(PREVIA, String(Date.now() + 12 * 60 * 60 * 1000)),
    bloquearLoja: () => localStorage.removeItem(PREVIA),
  };
})();
