import { isValidElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Image from "./opengraph-image";

const { loadFonts, renderImage } = vi.hoisted(() => ({
  loadFonts: vi.fn(),
  renderImage: vi.fn(),
}));

vi.mock("@/lib/og-font", () => ({ loadBrandOgFonts: loadFonts }));
vi.mock("next/og", () => ({
  ImageResponse: class {
    constructor(element: unknown, options: unknown) {
      renderImage(element, options);
    }
  },
}));

// Inspect the route's actual renderer input. A present but undefined
// fontFamily is different from an absent property in this renderer.
function fontFamilies(element: unknown): unknown[] {
  if (Array.isArray(element)) return element.flatMap(fontFamilies);
  if (!isValidElement<{ style?: object; children?: unknown }>(element)) return [];

  const { style, children } = element.props;
  return [
    ...(style && "fontFamily" in style ? [style.fontFamily] : []),
    ...fontFamilies(children),
  ];
}

function font(name: string, weight: 400 | 600) {
  return { name, weight, style: "normal", data: new ArrayBuffer(1) };
}

beforeEach(() => {
  loadFonts.mockReset();
  renderImage.mockClear();
});

describe("default Open Graph image font selection", () => {
  it("lets the renderer choose its default when every fetch fails", async () => {
    loadFonts.mockResolvedValue([]);

    await Image();

    expect(renderImage).toHaveBeenCalledTimes(1);
    const [element, options] = renderImage.mock.calls[0];
    expect(options).not.toHaveProperty("fonts");
    expect(fontFamilies(element)).toEqual([]);
  });

  it("keeps the available family and omits missing family declarations", async () => {
    const fonts = [font("Hanken Grotesk", 400)];
    loadFonts.mockResolvedValue(fonts);

    await Image();

    expect(renderImage).toHaveBeenCalledTimes(1);
    const [element, options] = renderImage.mock.calls[0];
    expect(options.fonts).toBe(fonts);
    expect(fontFamilies(element)).toEqual(Array(5).fill("Hanken Grotesk"));
  });

  it("preserves the branded families when all fonts load", async () => {
    const fonts = [
      font("Newsreader", 600),
      font("Hanken Grotesk", 400),
      font("Hanken Grotesk", 600),
      font("IBM Plex Mono", 600),
    ];
    loadFonts.mockResolvedValue(fonts);

    await Image();

    expect(renderImage).toHaveBeenCalledTimes(1);
    const [element, options] = renderImage.mock.calls[0];
    expect(options.fonts).toBe(fonts);
    expect(fontFamilies(element)).toEqual([
      "Newsreader",
      "Hanken Grotesk",
      "Newsreader",
      ...Array(4).fill("Hanken Grotesk"),
    ]);
  });
});
