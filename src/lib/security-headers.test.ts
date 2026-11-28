import { describe, expect, it } from "vitest";
import { createNonce, pageCsp } from "./security-headers";

describe("pageCsp", () => {
  it("producao: nonce, Supabase e Realtime liberados, sem eval", () => {
    const csp = pageCsp("abc", { supabaseUrl: "https://x.supabase.co", https: true });
    expect(csp).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic';");
    expect(csp).toContain("connect-src 'self' https://x.supabase.co wss://x.supabase.co");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("upgrade-insecure-requests");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("local: ws do Supabase local, eval so no dev, sem upgrade", () => {
    const csp = pageCsp("n", { supabaseUrl: "http://127.0.0.1:54321", dev: true });
    expect(csp).toContain("ws://127.0.0.1:54321");
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).not.toContain("upgrade-insecure-requests");
  });

  it("nonce muda a cada chamada", () => {
    expect(createNonce()).not.toBe(createNonce());
  });
});
