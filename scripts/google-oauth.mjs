#!/usr/bin/env node
/**
 * One-time: gets a Google OAuth refresh token so the app can send Gmail as SMTP_USER without a password.
 * Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local, from a Google Cloud OAuth client: a "Desktop app" client,
 * or a "Web application" client with this Authorized redirect URI added exactly: http://127.0.0.1:53682/callback
 * Opens Google's consent page; sign in AS the sending address. Saves GOOGLE_REFRESH_TOKEN into .env.local (never printed).
 * Run: node --env-file=.env.local scripts/google-oauth.mjs
 */
import { createServer } from "node:http";
import { readFileSync, writeFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";

const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret, SMTP_USER: user } = process.env;
if (!id || !secret) { console.error("Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env.local first."); process.exit(1); }

const state = randomBytes(16).toString("hex");
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (url.pathname !== "/callback") { res.writeHead(404).end(); return; }
  const fail = (msg) => { res.end(`Failed: ${msg}. You can close this tab.`); console.error(`Failed: ${msg}`); server.close(); process.exitCode = 1; };
  if (url.searchParams.get("state") !== state) return fail("state mismatch");
  if (url.searchParams.get("error")) return fail(url.searchParams.get("error"));
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code: url.searchParams.get("code") ?? "", client_id: id, client_secret: secret, redirect_uri: redirect, grant_type: "authorization_code" }),
  });
  const tok = await r.json();
  if (!tok.refresh_token) return fail(`no refresh token (${tok.error ?? r.status}). Remove the app at myaccount.google.com/permissions and run again.`);
  let env = readFileSync(".env.local", "utf8");
  env = /^GOOGLE_REFRESH_TOKEN=.*$/m.test(env) ? env.replace(/^GOOGLE_REFRESH_TOKEN=.*$/m, `GOOGLE_REFRESH_TOKEN=${tok.refresh_token}`) : `${env.replace(/\n?$/, "\n")}GOOGLE_REFRESH_TOKEN=${tok.refresh_token}\n`;
  writeFileSync(".env.local", env);
  res.end("Done. The refresh token is saved in .env.local. You can close this tab.");
  console.log("Saved GOOGLE_REFRESH_TOKEN to .env.local.");
  server.close();
});
const PORT = 53682;
const redirect = `http://127.0.0.1:${PORT}/callback`;
server.on("error", (e) => { console.error(`Could not listen on port ${PORT} (${e.code}). Close whatever is using it and run again.`); process.exit(1); });
server.listen(PORT, "127.0.0.1", () => {
  const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  for (const [k, v] of Object.entries({ client_id: id, redirect_uri: redirect, response_type: "code", scope: "https://mail.google.com/", access_type: "offline", prompt: "consent", state, ...(user ? { login_hint: user } : {}) })) auth.searchParams.set(k, v);
  console.log(`Sign in as ${user ?? "the sending address"} in the browser window that opens.\nIf none opens, visit:\n${auth}\n`);
  execFile("open", [auth.toString()], () => {});
});
