import { afterEach, describe, expect, it, vi } from "vitest";
import Image from "./opengraph-image";

// End to end: the real font loader and the real ImageResponse renderer, with
// only the network stubbed. The sibling test mocks both to check which font
// families the route declares; this one checks that an outage still yields
// a PNG.

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const ERROR_PAGE = "<!DOCTYPE html><html><body><h1>503 Service Unavailable</h1></body></html>";
const FONT_URL = "https://fonts.gstatic.com/s/test/font.ttf";
const FONT_CSS = `@font-face { src: url(${FONT_URL}) format('truetype'); }`;

function errorPage() {
  return new Response(ERROR_PAGE, {
    status: 503,
    headers: { "content-type": "text/html" },
  });
}

async function renderedBytes(): Promise<Uint8Array> {
  const response = await Image();
  return new Uint8Array(await response.arrayBuffer());
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("default Open Graph image during a font outage", () => {
  it("renders a PNG when the stylesheet request fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => errorPage()));

    const bytes = await renderedBytes();

    expect(Array.from(bytes.subarray(0, 8))).toEqual(PNG_SIGNATURE);
  });

  it("renders a PNG when the font file request fails after the stylesheet loads", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) =>
      String(input) === FONT_URL
        ? errorPage()
        : new Response(FONT_CSS, { headers: { "content-type": "text/css" } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const bytes = await renderedBytes();

    expect(fetchMock.mock.calls.map(([input]) => String(input))).toContain(FONT_URL);
    expect(Array.from(bytes.subarray(0, 8))).toEqual(PNG_SIGNATURE);
  });
});
