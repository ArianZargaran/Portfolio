import { startMurmuration } from "./murmuration-simulation";

export interface FieldInit {
  type: "init";
  canvas: OffscreenCanvas;
  width: number;
  height: number;
  dpr: number;
  reduced: boolean;
}
export interface FieldResize {
  type: "resize";
  width: number;
  height: number;
  dpr: number;
}

let dpr = 1;
let surface:
  | {
      clientWidth: number;
      clientHeight: number;
      width: number;
      height: number;
    }
  | undefined;
let simulation: ReturnType<typeof startMurmuration> | undefined;

self.onmessage = (event: MessageEvent<FieldInit | FieldResize>) => {
  const data = event.data;
  dpr = data.dpr;
  if (data.type === "init") {
    const canvas = data.canvas;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;
    surface = {
      clientWidth: data.width,
      clientHeight: data.height,
      get width() {
        return canvas.width;
      },
      set width(value: number) {
        canvas.width = value;
      },
      get height() {
        return canvas.height;
      },
      set height(value: number) {
        canvas.height = value;
      },
    };
    simulation = startMurmuration(
      surface,
      ctx,
      { devicePixelRatio: () => dpr },
      data.reduced,
    );
  } else if (surface && simulation) {
    surface.clientWidth = data.width;
    surface.clientHeight = data.height;
    simulation.resize();
  }
};
