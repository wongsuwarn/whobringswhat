/**
 * Instance health from Supabase's privileged metrics endpoint —
 * `/customer/v1/privileged/metrics` on the project domain, HTTP Basic auth
 * as `service_role`. This is the "is the database box itself struggling"
 * view (load, memory, disk) that no SQL query can answer.
 *
 * The password must be a new-style secret key (`sb_secret_…`) — the legacy
 * service-role JWT is rejected with a 401 (verified 2026-07). If production
 * still carries the legacy key, this section reads "unreachable" while
 * everything SQL-backed keeps working; swap the env var to the sb_secret
 * form to light it up.
 *
 * Null on any failure — the /ops page renders around the gap.
 */

export type PlatformMetrics = {
  /** 1-minute load average. */
  load1: number | null;
  memUsedBytes: number | null;
  memTotalBytes: number | null;
  /** The /data mount — where Postgres actually lives. */
  diskUsedBytes: number | null;
  diskSizeBytes: number | null;
  swapUsedBytes: number | null;
  swapTotalBytes: number | null;
  /** Cumulative OOM-kill count since boot — a counter, not a rate; any rise is the signal. */
  oomKillCount: number | null;
  /** Derived from the number of distinct `cpu="N"` labels on node_cpu_seconds_total. */
  numCpus: number | null;
};

const FETCH_TIMEOUT_MS = 5000;

/**
 * Last value of a series by name, optionally requiring a label substring
 * (e.g. `mountpoint="/data"`). Prometheus text format: `name{labels} value`.
 * The name must be followed by `{` or a space so `node_load1` never matches
 * `node_load15`. Values arrive in scientific notation; parseFloat copes.
 */
function seriesValue(
  lines: string[],
  name: string,
  label?: string,
): number | null {
  for (const line of lines) {
    if (!line.startsWith(name)) continue;
    const next = line[name.length];
    if (next !== "{" && next !== " ") continue;
    if (label && !line.includes(label)) continue;
    const value = parseFloat(line.slice(line.lastIndexOf(" ") + 1));
    if (Number.isFinite(value)) return value;
  }
  return null;
}

/** Count of distinct `cpu="N"` label values across a metric's series. */
function cpuLabelCount(lines: string[], name: string): number | null {
  const cpus = new Set<string>();
  for (const line of lines) {
    if (!line.startsWith(name)) continue;
    const next = line[name.length];
    if (next !== "{") continue;
    const match = line.match(/cpu="(\d+)"/);
    if (match) cpus.add(match[1]);
  }
  return cpus.size > 0 ? cpus.size : null;
}

export async function getPlatformMetrics(): Promise<PlatformMetrics | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;

  try {
    const res = await fetch(`${url}/customer/v1/privileged/metrics`, {
      headers: {
        Authorization: `Basic ${Buffer.from(`service_role:${key}`).toString("base64")}`,
      },
      // Supabase asks for at most one scrape a minute; the data cache keeps
      // us honest however often the page is refreshed.
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const lines = (await res.text()).split("\n");

    const memAvail = seriesValue(lines, "node_memory_MemAvailable_bytes");
    const memTotal = seriesValue(lines, "node_memory_MemTotal_bytes");
    const diskAvail = seriesValue(
      lines,
      "node_filesystem_avail_bytes",
      'mountpoint="/data"',
    );
    const diskSize = seriesValue(
      lines,
      "node_filesystem_size_bytes",
      'mountpoint="/data"',
    );
    const swapTotal = seriesValue(lines, "node_memory_SwapTotal_bytes");
    const swapFree = seriesValue(lines, "node_memory_SwapFree_bytes");

    return {
      load1: seriesValue(lines, "node_load1"),
      memUsedBytes:
        memAvail != null && memTotal != null ? memTotal - memAvail : null,
      memTotalBytes: memTotal,
      diskUsedBytes:
        diskAvail != null && diskSize != null ? diskSize - diskAvail : null,
      diskSizeBytes: diskSize,
      swapUsedBytes:
        swapTotal != null && swapFree != null ? swapTotal - swapFree : null,
      swapTotalBytes: swapTotal,
      oomKillCount: seriesValue(lines, "node_vmstat_oom_kill"),
      numCpus: cpuLabelCount(lines, "node_cpu_seconds_total"),
    };
  } catch {
    return null;
  }
}
