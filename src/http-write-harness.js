import assert from "node:assert/strict";
import { neonConfig } from "@neondatabase/serverless";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import worker from "./worker-sse.js";

let issuerCounter = 0;

// Writes through the HTTP worker against a faked Neon endpoint and returns what was persisted.
export async function writeAndRead(t, writes) {
  return (await writeThenRead(t, writes, [])).stored;
}

// Same, then reads each path back through read_digital_twin; returns { stored, read } where read
// holds the raw response text (a string value is returned as-is, structures as JSON).
export async function writeThenRead(t, writes, readPaths) {
  const { results, stored, read } = await attemptWrites(t, writes, readPaths);
  writes.forEach(([field], index) => assert.equal(results[index].success, true, `write of ${field}`));
  return { stored, read };
}

// Sends each write and returns every parsed tool result, refused ones included, with what was
// persisted and the read-backs.
export async function attemptWrites(t, writes, readPaths = []) {
  t.mock.method(console, "log", () => {});
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const publicJwk = { ...await exportJWK(publicKey), kid: "synthetic", alg: "RS256", use: "sig" };
  // The worker caches JWKS per issuer URL, so every call needs its own issuer and key pair.
  const issuer = `https://auth-${issuerCounter++}.example.invalid`;
  t.mock.method(globalThis, "fetch", async () => Response.json({ keys: [publicJwk] }));
  const token = await new SignJWT({ sub: "synthetic-user" })
    .setProtectedHeader({ alg: "RS256", kid: "synthetic" })
    .setIssuer(`${issuer}/`).setExpirationTime("5m").sign(privateKey);
  let persisted = { "1_declarative": {} };
  const originalFetch = neonConfig.fetchFunction;
  t.after(() => { neonConfig.fetchFunction = originalFetch; });
  neonConfig.fetchFunction = async (_url, options) => {
    const { query, params } = JSON.parse(options.body);
    if (!query.startsWith("SELECT")) persisted = JSON.parse(params[1]);
    return Response.json({
      fields: [{ name: "raw", dataTypeID: 25 }],
      rows: [[JSON.stringify(persisted)]], rowCount: 1, command: query.split(" ")[0],
    });
  };
  const env = { ORY_URL: issuer, DATABASE_URL: "postgresql://synthetic@ep-test.example.invalid/test" };
  const results = [];
  for (const [field, data] of writes) {
    const response = await worker.fetch(new Request("https://twin.example.invalid/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        jsonrpc: "2.0", id: 1, method: "tools/call",
        params: { name: "write_digital_twin", arguments: { path: `1_declarative.${field}`, data } },
      }),
    }), env);
    const body = await response.json();
    // A refused write comes back as a JSON-RPC error, not as a tool result.
    results.push(body.result
      ? JSON.parse(body.result.content[0].text)
      : { error: body.error.message, code: body.error.data?.code });
  }
  const read = {};
  for (const path of readPaths) {
    const response = await worker.fetch(new Request("https://twin.example.invalid/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        jsonrpc: "2.0", id: 2, method: "tools/call",
        params: { name: "read_digital_twin", arguments: { path: `1_declarative.${path}` } },
      }),
    }), env);
    read[path] = (await response.json()).result.content[0].text;
  }
  return { results, stored: persisted["1_declarative"], read };
}
