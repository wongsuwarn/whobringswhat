import { describe, expect, it } from "vitest";
import { MAP_HEIGHT, MAP_WIDTH, mapWindow, TILE_SIZE } from "./static-map";

describe("mapWindow", () => {
  it("puts the destination at the centre of the window", () => {
    const view = mapWindow(54.4, -3.0);
    expect(view.marker).toEqual({ x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 });
  });

  it("covers the whole window with tiles and nothing more", () => {
    // Ambleside, the Lake District sample's own postcode area.
    const view = mapWindow(54.4285, -2.9635);
    expect(view.tiles.length).toBeGreaterThan(0);
    // Only what a viewer is actually looking at — the OSM policy calls
    // fetching anything else bulk downloading. A 384x198 window can never
    // touch more than 3x2 tiles.
    expect(view.tiles.length).toBeLessThanOrEqual(6);

    // Every window pixel falls inside some tile.
    for (const [x, y] of [
      [0, 0],
      [MAP_WIDTH - 1, 0],
      [0, MAP_HEIGHT - 1],
      [MAP_WIDTH - 1, MAP_HEIGHT - 1],
      [MAP_WIDTH / 2, MAP_HEIGHT / 2],
    ]) {
      const covered = view.tiles.some(
        (t) =>
          x >= t.left && x < t.left + TILE_SIZE && y >= t.top && y < t.top + TILE_SIZE,
      );
      expect(covered).toBe(true);
    }
  });

  it("keeps tile coordinates inside the zoom level's grid", () => {
    const n = 2 ** 13;
    for (const [lat, lon] of [
      [54.4, -3.0],
      [51.5, 0.0],
      [55.9, -179.99],
      [55.9, 179.99],
    ]) {
      for (const t of mapWindow(lat, lon).tiles) {
        expect(t.x).toBeGreaterThanOrEqual(0);
        expect(t.x).toBeLessThan(n);
        expect(t.y).toBeGreaterThanOrEqual(0);
        expect(t.y).toBeLessThan(n);
      }
    }
  });

  it("moves north-east as latitude rises and longitude increases", () => {
    const here = mapWindow(54.4, -3.0).tiles[0];
    const east = mapWindow(54.4, -2.0).tiles[0];
    const north = mapWindow(55.4, -3.0).tiles[0];
    expect(east.x).toBeGreaterThan(here.x);
    // Mercator y grows southward, so further north is a smaller y.
    expect(north.y).toBeLessThan(here.y);
  });

  it("asks for no tile at all beyond the poles", () => {
    // Nothing real is up here, but a bad geocode must not produce a 404 loop.
    const view = mapWindow(89.9, 0, { zoom: 1, height: 4096 });
    for (const t of view.tiles) {
      expect(t.y).toBeGreaterThanOrEqual(0);
      expect(t.y).toBeLessThan(2);
    }
  });
});
