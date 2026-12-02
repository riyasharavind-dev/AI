export type PresetPosition =
  | "top-center"
  | "bottom-center"
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right";

export interface PositionState {
  mode: "preset" | "custom";
  preset: PresetPosition | null;
  x: number;
  y: number;
}
