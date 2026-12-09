import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  RPC_GRANT_EXPECTATIONS,
  type RpcGrantKind,
} from "./rpc-grants";

const SRC = resolve("src");
const SQL_EXPECT = resolve(
  "supabase/migration-tests/0130/expected_grants.sql",
);
const MIGRATION = resolve("supabase/migrations/0130_advisor_grants.sql");

const RPC_CALL = /\.rpc\(\s*['"`]([^'"`]+)['"`]/g;
const SQL_ROW =
  /\(\s*'([^']+)',\s*'public\.([^']+)',\s*(true|false),\s*(true|false),\s*(true|false)\s*\)/g;

const APP_KINDS: RpcGrantKind[] = ["app", "anon-app", "ops"];

/** Skip the grant table itself: its JSDoc mentions `.rpc(` as documentation. */
const SKIP_RPC_SCAN = new Set(["rpc-grants.ts", "rpc-grants.test.ts"]);

function walkTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const st = statSync(path);
    if (st.isDirectory()) out.push(...walkTsFiles(path));
    else if (
      (name.endsWith(".ts") || name.endsWith(".tsx")) &&
      !SKIP_RPC_SCAN.has(name)
    )
      out.push(path);
  }
  return out;
}

function srcRpcNames(): string[] {
  const names = new Set<string>();
  for (const file of walkTsFiles(SRC)) {
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(RPC_CALL)) names.add(match[1]);
  }
  return [...names].sort();
}

function sqlExpectationNames(): string[] {
  const text = readFileSync(SQL_EXPECT, "utf8");
  const names: string[] = [];
  for (const match of text.matchAll(SQL_ROW)) names.push(match[1]);
  return names.sort();
}

describe("RPC grant expectation table", () => {
  it("lists every .rpc( name used in src/", () => {
    const table = new Set(RPC_GRANT_EXPECTATIONS.map((row) => row.name));
    const missing = srcRpcNames().filter((name) => !table.has(name));
    expect(missing).toEqual([]);
  });

  it("covers src/ rpc names as app, anon-app, or ops rows", () => {
    const byName = new Map(
      RPC_GRANT_EXPECTATIONS.map((row) => [row.name, row]),
    );
    for (const name of srcRpcNames()) {
      const row = byName.get(name);
      expect(row, `${name} missing from RPC_GRANT_EXPECTATIONS`).toBeTruthy();
      expect(APP_KINDS, name).toContain(row!.kind);
    }
  });

  it("gives authenticated EXECUTE to every user-session src rpc, and not to ops", () => {
    const byName = new Map(
      RPC_GRANT_EXPECTATIONS.map((row) => [row.name, row]),
    );
    for (const name of srcRpcNames()) {
      const row = byName.get(name)!;
      if (row.kind === "ops") {
        expect(row.authenticated, name).toBe(false);
        expect(row.anon, name).toBe(false);
      } else {
        expect(row.authenticated, name).toBe(true);
      }
    }
  });

  it("keeps anon EXECUTE only on signed-out-path RPCs", () => {
    for (const row of RPC_GRANT_EXPECTATIONS) {
      if (row.kind === "anon-app") expect(row.anon).toBe(true);
      if (row.kind === "app") expect(row.anon).toBe(false);
    }
  });

  it("matches supabase/migration-tests/0130/expected_grants.sql by name", () => {
    const fromTs = RPC_GRANT_EXPECTATIONS.map((row) => row.name).sort();
    expect(sqlExpectationNames()).toEqual(fromTs);
  });

  it("locks the two internal helpers and does not revoke anon/RLS/ops functions", () => {
    const sql = readFileSync(MIGRATION, "utf8").toLowerCase();
    expect(sql).toContain(
      "revoke all on function public.mint_or_reuse_person_key(uuid) from public, anon, authenticated;",
    );
    expect(sql).toContain(
      "revoke all on function public.list_broadcast_topic(uuid) from public, anon, authenticated;",
    );
    expect(sql).toContain(
      "alter function public.is_person_color(text) set search_path = public;",
    );
    expect(sql).toContain(
      "alter function public.set_updated_at() set search_path = public;",
    );
    expect(sql).toContain(
      "alter function public.dinner_party_size(text, integer, integer) set search_path = public;",
    );

    const mustNotRevoke = [
      "is_trip_member",
      "list_owner_visible",
      "is_item_claimant",
      "item_claim_visible",
      "message_item_visible",
      "can_see_real_name",
      "member_invited_email",
      "member_invite_pending",
      "can_read_broadcast_topic",
      "can_write_list",
      "preview_trip_by_token",
      "preview_by_invite_code",
      "preview_trip_debrief",
      "preview_template_by_slug",
      "list_web_published_template_slugs",
      "resolve_member_invite_token",
      "rsvp_dinner_guest",
      "delete_guest_rsvp",
      "resolve_guest_secret",
      "dinner_public_facts",
      "ops_metrics",
      "ops_activation_funnel",
      "ops_landing_cta_metrics",
      "record_ops_snapshot",
      "increment_landing_cta_click",
      "test_account_ids",
      "mask_item_status_for_broadcast",
      "rls_auto_enable",
    ];
    for (const name of mustNotRevoke) {
      expect(sql).not.toMatch(
        new RegExp(`revoke all on function public\\.${name}\\b`),
      );
    }
  });
});
