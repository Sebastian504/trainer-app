/**
 * The app's font for the ride image. An SVG drawn as an image cannot see the fonts of the page, so
 * they are put into the SVG itself. The files are those the app loads, so this works offline.
 */
import ext500 from '@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-ext-500-normal.woff2?url';
import ext600 from '@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-ext-600-normal.woff2?url';
import ext700 from '@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-ext-700-normal.woff2?url';
import latin500 from '@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-500-normal.woff2?url';
import latin600 from '@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-600-normal.woff2?url';
import latin700 from '@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-700-normal.woff2?url';

const LATIN =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const LATIN_EXT =
  'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';

const FILES: [string, number, string][] = [
  [latin500, 500, LATIN],
  [latin600, 600, LATIN],
  [latin700, 700, LATIN],
  [ext500, 500, LATIN_EXT],
  [ext600, 600, LATIN_EXT],
  [ext700, 700, LATIN_EXT],
];

async function dataUrl(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Font ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:font/woff2;base64,${btoa(binary)}`;
}

let style: Promise<string> | undefined;

/** A `<style>` with the font faces; empty when they cannot be had, so the card is still drawn */
export function cardFontStyle(): Promise<string> {
  style ??= Promise.all(
    FILES.map(
      async ([url, weight, range]) =>
        `@font-face{font-family:'Barlow Semi Condensed';font-weight:${weight};src:url(${await dataUrl(url)}) format('woff2');unicode-range:${range}}`,
    ),
  ).then(
    (faces) => `<style>${faces.join('')}</style>`,
    () => {
      style = undefined; // try again with the next card
      return '';
    },
  );
  return style;
}
