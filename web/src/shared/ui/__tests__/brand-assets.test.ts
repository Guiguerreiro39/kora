import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

function readPngDimensions(buffer: Buffer): { width: number; height: number } {
  // PNG signature (8 bytes) + IHDR chunk length (4) + "IHDR" (4) + width (4 BE) + height (4 BE)
  const pngSignature = "89504e470d0a1a0a";
  expect(buffer.subarray(0, 8).toString("hex")).toBe(pngSignature);
  expect(buffer.subarray(12, 16).toString("ascii")).toBe("IHDR");
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

function readIcoImageSizes(buffer: Buffer): Array<{ width: number; height: number }> {
  // ICO header: reserved(2)=0, type(2)=1, count(2)
  expect(buffer.readUInt16LE(0)).toBe(0);
  expect(buffer.readUInt16LE(2)).toBe(1);
  const count = buffer.readUInt16LE(4);
  const sizes: Array<{ width: number; height: number }> = [];
  for (let i = 0; i < count; i++) {
    const offset = 6 + i * 16;
    const rawW = buffer.readUInt8(offset);
    const rawH = buffer.readUInt8(offset + 1);
    sizes.push({
      width: rawW === 0 ? 256 : rawW,
      height: rawH === 0 ? 256 : rawH,
    });
  }
  return sizes;
}

describe("Kora Brand Asset Kit", () => {
  const webRoot = process.cwd();
  const publicDir = join(webRoot, "public");
  const repoRoot = resolve(webRoot, "..");

  it("provides an adaptive SVG favicon matching the branching-path K emblem", () => {
    const faviconSvgPath = join(publicDir, "favicon.svg");
    expect(existsSync(faviconSvgPath)).toBe(true);

    const svg = readFileSync(faviconSvgPath, "utf8");
    expect(svg).toContain("<svg");
    expect(svg).toMatch(/prefers-color-scheme:\s*dark/);
    expect(svg.toLowerCase()).toContain("#171717");
    expect(svg.toLowerCase()).toContain("#ededed");
    expect(svg.toLowerCase()).toContain("#c4460f");
    expect(svg.toLowerCase()).toContain("#e8825a");
    // 6 geometric nodes of the branching-path K mark
    expect((svg.match(/<circle\b/g) ?? []).length).toBe(6);
  });

  it("provides a multi-size favicon.ico (16x16, 32x32, 48x48)", () => {
    const icoPath = join(publicDir, "favicon.ico");
    expect(existsSync(icoPath)).toBe(true);

    const icoBuf = readFileSync(icoPath);
    const sizes = readIcoImageSizes(icoBuf);
    expect(sizes).toEqual(
      expect.arrayContaining([
        { width: 16, height: 16 },
        { width: 32, height: 32 },
        { width: 48, height: 48 },
      ]),
    );
  });

  it("provides PNG app icons and Apple touch icon at exact required dimensions", () => {
    const expectedPngs: Array<{ file: string; width: number; height: number }> = [
      { file: "apple-touch-icon.png", width: 180, height: 180 },
      { file: "icon-192.png", width: 192, height: 192 },
      { file: "icon-512.png", width: 512, height: 512 },
      { file: "og-image.png", width: 1200, height: 630 },
    ];

    for (const { file, width, height } of expectedPngs) {
      const filePath = join(publicDir, file);
      expect(existsSync(filePath), `${file} must exist`).toBe(true);
      const dims = readPngDimensions(readFileSync(filePath));
      expect(dims, `${file} dimensions`).toEqual({ width, height });
    }
  });

  it("provides a valid site.webmanifest referencing /icon-192.png and /icon-512.png", () => {
    const manifestPath = join(publicDir, "site.webmanifest");
    expect(existsSync(manifestPath)).toBe(true);

    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
      name?: string;
      short_name?: string;
      start_url?: string;
      display?: string;
      background_color?: string;
      theme_color?: string;
      icons?: Array<{ src?: string; sizes?: string; type?: string }>;
    };

    expect(manifest.name).toBe("Kora");
    expect(manifest.short_name).toBe("Kora");
    expect(manifest.start_url).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.background_color).toBe("#ffffff");
    expect(manifest.theme_color).toBe("#ffffff");
    expect(manifest.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ src: "/icon-192.png", sizes: "192x192", type: "image/png" }),
        expect.objectContaining({ src: "/icon-512.png", sizes: "512x512", type: "image/png" }),
      ]),
    );
  });

  it("provides light and dark README logo banners under docs/assets/ and wires them into root README.md", () => {
    const lightBanner = join(repoRoot, "docs/assets/kora-banner-light.svg");
    const darkBanner = join(repoRoot, "docs/assets/kora-banner-dark.svg");
    expect(existsSync(lightBanner)).toBe(true);
    expect(existsSync(darkBanner)).toBe(true);

    const lightSvg = readFileSync(lightBanner, "utf8");
    const darkSvg = readFileSync(darkBanner, "utf8");
    expect(lightSvg.toLowerCase()).toContain("#c4460f");
    expect(darkSvg.toLowerCase()).toContain("#e8825a");

    const readme = readFileSync(join(repoRoot, "README.md"), "utf8");
    expect(readme).toContain("docs/assets/kora-banner-dark.svg");
    expect(readme).toContain("docs/assets/kora-banner-light.svg");
    expect(readme).toContain("prefers-color-scheme: dark");
  });

  it("provides matched light and dark editorial illustration pairs under public/illustrations/", () => {
    const illustrationsDir = join(publicDir, "illustrations");
    const expectedFiles = [
      "ledger-architecture-light.webp",
      "ledger-architecture-dark.webp",
      "ledger-study-light.webp",
      "ledger-study-dark.webp",
      "ledger-compass-light.webp",
      "ledger-compass-dark.webp",
    ];

    for (const file of expectedFiles) {
      const filePath = join(illustrationsDir, file);
      expect(existsSync(filePath), `${file} must exist`).toBe(true);
      const buf = readFileSync(filePath);
      expect(buf.subarray(0, 4).toString("ascii")).toBe("RIFF");
      expect(buf.subarray(8, 12).toString("ascii")).toBe("WEBP");
      expect(buf.byteLength).toBeGreaterThan(10_000);
    }
  });
});
