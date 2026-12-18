import React from 'react';
import atlasData from '../utils/dstEmojiAtlas.json';

interface DstGlyph {
  x: number;
  y: number;
  w: number;
  h: number;
  code: string;
  label: string;
}

interface DstAtlas {
  image: string;
  scaleW: number;
  scaleH: number;
  count: number;
  glyphs: Record<string, DstGlyph>;
}

const ATLAS = atlasData as DstAtlas;

interface DstTextProps {
  text: string;
}

/**
 * Renders Don't Starve Together text using the authentic Klei in-game emoji sprite atlas
 * extracted from `fonts/emoji.zip` (U+F0000 ~ U+F0031).
 * Any unknown/unmapped private-use character is preserved verbatim so it renders as □.
 */
export const DstText: React.FC<DstTextProps> = ({ text }) => {
  if (!text) return null;

  const nodes: React.ReactNode[] = [];
  let buffer = '';
  let keyIdx = 0;

  for (const ch of text) {
    const cp = ch.codePointAt(0);
    const glyph = cp !== undefined ? ATLAS.glyphs[String(cp)] : undefined;
    if (glyph) {
      if (buffer) {
        nodes.push(buffer);
        buffer = '';
      }
      const bgSizeX = (ATLAS.scaleW / glyph.w) * 100;
      const bgSizeY = (ATLAS.scaleH / glyph.h) * 100;
      const posX = ATLAS.scaleW > glyph.w ? (glyph.x / (ATLAS.scaleW - glyph.w)) * 100 : 0;
      const posY = ATLAS.scaleH > glyph.h ? (glyph.y / (ATLAS.scaleH - glyph.h)) * 100 : 0;

      nodes.push(
        <span
          key={keyIdx++}
          className="dst-sprite-emoji"
          role="img"
          aria-label={glyph.label}
          title={`饥荒游戏内图标：${glyph.label} (${glyph.code})`}
          style={{
            backgroundImage: `url('${ATLAS.image}')`,
            backgroundSize: `${bgSizeX.toFixed(4)}% ${bgSizeY.toFixed(4)}%`,
            backgroundPosition: `${posX.toFixed(4)}% ${posY.toFixed(4)}%`,
          }}
        />
      );
    } else {
      buffer += ch;
    }
  }

  if (buffer) {
    nodes.push(buffer);
  }

  return <>{nodes}</>;
};
