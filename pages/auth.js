// ============================================================
//  SoloSmart — Módulo de Autenticação (v2)
//  Backend: Cloudflare Worker + Turso (Better Auth)
//  Uso: <script src="auth.js"></script> antes de outros scripts
// ============================================================

const SoloSmart = (function () {
  // ----------------------------------------------------------
  // Configuração da API
  // ----------------------------------------------------------
  // Detecção automática de ambiente:
  // - localhost / 127.0.0.1 -> Worker local (wrangler dev)
  // - github.io -> Worker de produção
  const API_URL =
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1"
      ? "http://localhost:8787"
      : "https://solosmart-api.kemp-ricardo.workers.dev"; // <-- ajustar após deploy

  const CHAVE_USUARIO = "solosmart_usuario";

  // ----------------------------------------------------------
  // Wrapper de fetch
  // ----------------------------------------------------------
  async function api(path, options = {}) {
    const response = await fetch(`${API_URL}${path}`, {
      ...options,
      credentials: "include", // ESSENCIAL para cookie cross-origin
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {})
      }
    });
    return response;
  }

  async function parseJson(response) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }

  function extrairMensagemErro(body, fallback) {
    if (!body) return fallback;
    return (
      body.message ||
      body.error ||
      body.mensagem ||
      fallback
    );
  }

  // ----------------------------------------------------------
  // Cache local de UI (sessionStorage)
  // ----------------------------------------------------------
  // A fonte de verdade é o cookie HttpOnly do Better Auth.
  // Este cache serve apenas para renderização rápida da UI.
  function salvarUsuarioLocal(usuario) {
    try {
      sessionStorage.setItem(CHAVE_USUARIO, JSON.stringify(usuario));
    } catch (e) {
      console.warn("Não foi possível salvar sessão local:", e);
    }
  }

  function obterUsuarioLocal() {
    try {
      const bruto = sessionStorage.getItem(CHAVE_USUARIO);
      return bruto ? JSON.parse(bruto) : null;
    } catch {
      limparSessaoLocal();
      return null;
    }
  }

  function limparSessaoLocal() {
    try {
      sessionStorage.removeItem(CHAVE_USUARIO);
    } catch {
      /* ignora */
    }
  }

  // ----------------------------------------------------------
  // Sessão
  // ----------------------------------------------------------
  async function getSession() {
    const response = await api("/api/auth/get-session");
    if (!response.ok) return null;
    const body = await parseJson(response);
    return body && body.user ? body : null;
  }

  async function login(email, senha) {
    const response = await api("/api/auth/sign-in/email", {
      method: "POST",
      body: JSON.stringify({ email, password: senha })
    });
    const body = await parseJson(response);

    if (!response.ok || !body?.user) {
      throw new Error(
        extrairMensagemErro(body, "E-mail ou senha incorretos.")
      );
    }

    salvarUsuarioLocal(body.user);
    return body.user;
  }

  async function cadastrar(dados) {
    // dados = { empresa: {nome, cnpj, email, telefone, cidade, estado},
    //           responsavel: {nome, email, senha} }
    const response = await api("/api/onboarding", {
      method: "POST",
      body: JSON.stringify(dados)
    });
    const body = await parseJson(response);

    if (!response.ok || !body?.user) {
      throw new Error(
        extrairMensagemErro(body, "Não foi possível criar sua conta.")
      );
    }

    // Após onboarding, faz login automático para obter cookie de sessão
    await login(dados.responsavel.email, dados.responsavel.senha);

    return body;
  }

  async function sair() {
    try {
      await api("/api/auth/sign-out", { method: "POST" });
    } catch (e) {
      console.warn("Erro no sign-out:", e);
    }
    limparSessaoLocal();
    window.location.href = "login.html";
  }

  // ----------------------------------------------------------
  // Proteção de páginas
  // ----------------------------------------------------------
  async function protegerPagina(opcoes = {}) {
    const paginaLogin = opcoes.paginaLogin || "login.html";

    const sessao = await getSession();

    if (!sessao) {
      limparSessaoLocal();
      window.location.href = paginaLogin;
      throw new Error("Não autenticado.");
    }

    // Atualiza o cache local com os dados atuais
    salvarUsuarioLocal(sessao.user);
    return sessao.user;
  }

  // ----------------------------------------------------------
  // Perfil de negócio
  // ----------------------------------------------------------
  async function bootstrapProfile() {
    const response = await api("/api/profile/bootstrap", { method: "POST" });
    const body = await parseJson(response);

    if (!response.ok) {
      throw new Error(
        extrairMensagemErro(body, "Falha ao criar perfil de negócio.")
      );
    }
    return body;
  }

  // ----------------------------------------------------------
  // API pública
  // ----------------------------------------------------------
  return {
    // Configuração
    API_URL,
    // Sessão
    getSession,
    login,
    cadastrar,
    sair,
    protegerPagina,
    // Perfil
    bootstrapProfile,
    // Cache local
    salvarUsuarioLocal,
    obterUsuarioLocal,
    limparSessaoLocal,
    // Fetch genérico
    api
  };
})();