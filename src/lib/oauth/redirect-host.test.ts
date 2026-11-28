import { describe, expect, it } from "vitest";
import { describeRedirect } from "./redirect-host";

describe("describeRedirect", () => {
  it.each([
    ["https://claude.ai/api/mcp/auth_callback", "claude.ai"],
    ["https://claude.com/callback", "claude.com"],
    ["https://app.claude.ai/callback", "app.claude.ai"],
    ["http://localhost:53682/callback", "localhost:53682"],
    ["http://127.0.0.1:8080/cb", "127.0.0.1:8080"],
    ["http://[::1]:8080/cb", "[::1]:8080"],
  ])("conhece %s", (uri, host) => {
    expect(describeRedirect(uri)).toEqual({ host, known: true });
  });

  it.each([
    ["https://evil.com/callback", "evil.com"],
    ["https://claude.ai.evil.com/callback", "claude.ai.evil.com"],
    ["https://evilclaude.ai/callback", "evilclaude.ai"],
    ["http://claude.ai/callback", "claude.ai"],
    ["https://claude.ai@evil.com/callback", "evil.com"],
    ["https://user@claude.ai/callback", "claude.ai"],
    ["cursor://anysphere.cursor-retrieval/callback", "cursor://anysphere.cursor-retrieval"],
    ["nao e url", "nao e url"],
  ])("avisa sobre %s", (uri, host) => {
    expect(describeRedirect(uri)).toEqual({ host, known: false });
  });
});
