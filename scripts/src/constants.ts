export const COMMAND_PREFIX = "ybbd:";
export const DEFAULT_ITEM = "stone";
export const EXTRA_SCALE = 0.001;

export type AnimParams = {
  // Position
  xpos?: number;
  ypos?: number;
  zpos?: number;

  // Rotation
  xrot?: number;
  yrot?: number;
  zrot?: number;

  // Scale
  scale?: number;
  xzscale?: number;
  yscale?: number;

  // Base Position
  xbasepos?: number;
  ybasepos?: number;
  zbasepos?: number;

  item?: string;
};

export const AnimParamKeys = [
  "xpos",
  "ypos",
  "zpos",
  "xrot",
  "yrot",
  "zrot",
  "scale",
  "xzscale",
  "yscale",
  "xbasepos",
  "ybasepos",
  "zbasepos",
  "item",
] as const;
export const MAX_EXPRESSION_CACHE_SIZE = 1000;
