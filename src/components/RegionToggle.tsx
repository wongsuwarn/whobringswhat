import type { Region } from "@/lib/region-copy";

const item = "inline-flex min-h-6 items-center";

export function RegionToggle({ region }: { region: Region }) {
  return (
    <span
      role="group"
      aria-label="UK or US English"
      className="stencil inline-flex items-center gap-2 text-faint"
    >
      <Choice value="uk" current={region} />
      <span aria-hidden="true">·</span>
      <Choice value="us" current={region} />
    </span>
  );
}

function Choice({ value, current }: { value: Region; current: Region }) {
  const label = value === "uk" ? "UK" : "US";
  if (value === current) {
    return (
      <span aria-current="true" className={`${item} text-ink`}>
        {label}
      </span>
    );
  }
  return (
    <a
      href={`?region=${value}`}
      className={`${item} underline underline-offset-4 hover:text-ink`}
    >
      {label}
    </a>
  );
}
