import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  resolve("supabase/migrations/0121_ops_platform_metric_history.sql"),
  "utf8",
).toLowerCase();

describe("0121 ops platform metric history migration", () => {
  it("adds nullable columns for each live gauge without rewriting old rows", () => {
    for (const column of [
      "connections integer",
      "platform_disk_used_bytes bigint",
      "platform_disk_total_bytes bigint",
      "platform_memory_used_bytes bigint",
      "platform_memory_total_bytes bigint",
      "platform_load1 double precision",
    ]) {
      expect(sql).toContain(`add column ${column}`);
    }
    expect(sql).not.toMatch(/add column [^;]+ not null/);
  });

  it("drops the old signature before recreating the snapshot RPC", () => {
    const dropAt = sql.indexOf(
      "drop function public.record_ops_snapshot(text, text[])",
    );
    const createAt = sql.indexOf("create function public.record_ops_snapshot(");

    expect(dropAt).toBeGreaterThan(-1);
    expect(createAt).toBeGreaterThan(dropAt);
  });

  it("writes and upserts all externally supplied gauges", () => {
    for (const column of [
      "connections",
      "platform_disk_used_bytes",
      "platform_disk_total_bytes",
      "platform_memory_used_bytes",
      "platform_memory_total_bytes",
      "platform_load1",
    ]) {
      expect(sql).toContain(`${column} = excluded.${column}`);
    }
  });

  it("keeps the new RPC service-role-only", () => {
    expect(sql).toMatch(
      /revoke all on function public\.record_ops_snapshot\([\s\S]+?\) from public, anon, authenticated;/,
    );
    expect(sql).toMatch(
      /grant execute on function public\.record_ops_snapshot\([\s\S]+?\) to service_role;/,
    );
  });
});
