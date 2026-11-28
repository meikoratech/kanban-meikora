/**
 * Endereco de volta do consentimento OAuth. O registro dinamico de clientes esta
 * ligado, entao qualquer um pode registrar um cliente chamado "Claude" com um
 * redirect proprio: a tela mostra o host e avisa quando ele nao e conhecido.
 */
const KNOWN_DOMAINS = ["claude.ai", "claude.com"];
const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

export type RedirectHost = { host: string; known: boolean };

export function describeRedirect(uri: string): RedirectHost {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return { host: uri, known: false };
  }
  const isWeb = url.protocol === "https:" || url.protocol === "http:";
  // Esquema proprio (app://...) nao tem host confiavel: mostra o esquema junto.
  const host = isWeb && url.host ? url.host : `${url.protocol}//${url.host}`;
  if (url.username || url.password) return { host, known: false };

  const hostname = url.hostname.toLowerCase();
  if (LOOPBACK_HOSTS.includes(hostname)) return { host, known: isWeb };
  const known =
    url.protocol === "https:" &&
    KNOWN_DOMAINS.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
  return { host, known };
}
