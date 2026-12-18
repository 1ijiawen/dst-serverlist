import React from 'react';
import avatarAtlas from '../utils/dstAvatarAtlas.json';
import { getCharacterInfo } from '../utils/dstMeta';

interface AvatarRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface AvatarAtlasData {
  image: string;
  scaleW: number;
  scaleH: number;
  avatars: Record<string, AvatarRect>;
}

const ATLAS = avatarAtlas as AvatarAtlasData;

interface DstAvatarProps {
  prefab: string;
  size?: number;
}

export const DstAvatar: React.FC<DstAvatarProps> = ({ prefab, size = 38 }) => {
  const key = (prefab || '').trim().toLowerCase();
  const charInfo = getCharacterInfo(key);

  const spriteKey = !key
    ? 'unknown'
    : ATLAS.avatars[key]
    ? key
    : 'mod';
  const rect = ATLAS.avatars[spriteKey] ?? ATLAS.avatars.unknown;

  const bgSizeX = (ATLAS.scaleW / rect.w) * 100;
  const bgSizeY = (ATLAS.scaleH / rect.h) * 100;
  const posX = ATLAS.scaleW > rect.w ? (rect.x / (ATLAS.scaleW - rect.w)) * 100 : 0;
  const posY = ATLAS.scaleH > rect.h ? (rect.y / (ATLAS.scaleH - rect.h)) * 100 : 0;

  return (
    <span
      className="dst-char-portrait"
      role="img"
      aria-label={charInfo.name}
      title={charInfo.name}
      style={{
        width: size,
        height: size,
        backgroundImage: `url('${ATLAS.image}')`,
        backgroundSize: `${bgSizeX.toFixed(4)}% ${bgSizeY.toFixed(4)}%`,
        backgroundPosition: `${posX.toFixed(4)}% ${posY.toFixed(4)}%`,
      }}
    />
  );
};
