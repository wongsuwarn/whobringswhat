import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  getOpsMetrics: vi.fn(),
  getPlatformMetrics: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: mocks.createAdminClient,
}));
vi.mock("@/lib/ops/metrics", () => ({
  getOpsMetrics: mocks.getOpsMetrics,
}));
vi.mock("@/lib/ops/prometheus", () => ({
  getPlatformMetrics: mocks.getPlatformMetrics,
}));

import { GET } from "@/app/api/ops-snapshot/route";

function request(secret = "snapshot-secret") {
  return new Request("https://wepacktogether.com/api/ops-snapshot", {
    headers: { authorization: `Bearer ${secret}` },
  });
}

describe("GET /api/ops-snapshot", () => {
  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", "snapshot-secret");
    vi.stubEnv("FOUNDER_EMAIL", "founder@example.com");
    mocks.createAdminClient.mockReset();
    mocks.getOpsMetrics.mockReset();
    mocks.getPlatformMetrics.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("keeps the cron door invisible without the bearer secret", async () => {
    const response = await GET(request("wrong"));

    expect(response.status).toBe(404);
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it("passes live connection and platform gauges to the snapshot RPC", async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null });
    mocks.createAdminClient.mockReturnValue({ rpc });
    mocks.getOpsMetrics.mockResolvedValue({ connections: 9 });
    mocks.getPlatformMetrics.mockResolvedValue({
      load1: 0.75,
      memUsedBytes: 400,
      memTotalBytes: 1000,
      diskUsedBytes: 3000,
      diskSizeBytes: 5000,
      swapUsedBytes: 0,
      swapTotalBytes: 100,
      oomKillCount: 0,
      numCpus: 2,
    });

    const response = await GET(request());

    expect(response.status).toBe(200);
    expect(mocks.getOpsMetrics).toHaveBeenCalledOnce();
    expect(mocks.getPlatformMetrics).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledWith("record_ops_snapshot", {
      p_founder_email: "founder@example.com",
      p_excluded_emails: expect.any(Array),
      p_connections: 9,
      p_platform_disk_used_bytes: 3000,
      p_platform_disk_total_bytes: 5000,
      p_platform_memory_used_bytes: 400,
      p_platform_memory_total_bytes: 1000,
      p_platform_load1: 0.75,
    });
    await expect(response.json()).resolves.toEqual({ ok: true });
  });

  it("still records the reconstructible daily counts when live gauges fail", async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null });
    mocks.createAdminClient.mockReturnValue({ rpc });
    mocks.getOpsMetrics.mockResolvedValue(null);
    mocks.getPlatformMetrics.mockResolvedValue(null);

    const response = await GET(request());

    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith(
      "record_ops_snapshot",
      expect.objectContaining({
        p_connections: null,
        p_platform_disk_used_bytes: null,
        p_platform_disk_total_bytes: null,
        p_platform_memory_used_bytes: null,
        p_platform_memory_total_bytes: null,
        p_platform_load1: null,
      }),
    );
  });

  it("returns an error without exposing the RPC beyond the cron route", async () => {
    const rpc = vi.fn().mockResolvedValue({ error: { message: "snapshot failed" } });
    mocks.createAdminClient.mockReturnValue({ rpc });
    mocks.getOpsMetrics.mockResolvedValue(null);
    mocks.getPlatformMetrics.mockResolvedValue(null);

    const response = await GET(request());

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      ok: false,
      error: "snapshot failed",
    });
  });
});
