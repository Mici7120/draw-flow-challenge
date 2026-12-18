/// <reference types="vite/client" />

declare module "*.vue" {
  import type { DefineComponent } from "vue";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, any>;
  export default component;
}

declare module "drawflow" {
  export interface DrawflowConnection {
    node: string;
    input?: string;
    output?: string;
  }

  export interface DrawflowPortMap {
    [slot: string]: {
      connections: DrawflowConnection[];
    };
  }

  export interface DrawflowNodeRecord {
    id: number;
    name: string;
    data: Record<string, unknown>;
    class: string;
    html: string;
    typenode: boolean | string;
    inputs: DrawflowPortMap;
    outputs: DrawflowPortMap;
    pos_x: number;
    pos_y: number;
  }

  export interface DrawflowExportPayload {
    drawflow: {
      Home: {
        data: Record<string, DrawflowNodeRecord>;
      };
    };
  }

  export default class Drawflow {
    drawflow: DrawflowExportPayload;
    zoom: number;
    zoom_max: number;
    zoom_min: number;
    zoom_value: number;
    zoom_last_value: number;
    canvas_x: number;
    canvas_y: number;
    reroute: boolean;
    editor_mode: "edit" | "fixed" | "view";
    precanvas: HTMLElement | null;
    node_selected: HTMLElement | null;
    connection_selected: HTMLElement | null;

    constructor(container: HTMLElement, render?: unknown, parent?: unknown);
    start(): void;
    clear(): void;
    export(): DrawflowExportPayload;
    import(data: DrawflowExportPayload, notifi?: boolean): void;
    addNode(
      name: string,
      inputs: number,
      outputs: number,
      posx: number,
      posy: number,
      className: string,
      data: Record<string, unknown>,
      html: string,
      typenode?: boolean | string,
    ): number;
    removeNodeId(id: string): void;
    addConnection(
      idOutput: string | number,
      idInput: string | number,
      outputClass: string,
      inputClass: string,
    ): void;
    removeSingleConnection(
      idOutput: string | number,
      idInput: string | number,
      outputClass: string,
      inputClass: string,
    ): void;
    updateConnectionNodes(id: string): void;
    zoom_in(): void;
    zoom_out(): void;
    zoom_reset(): void;
    zoom_refresh(): void;
    on(event: string, callback: (...args: unknown[]) => void): void;
    removeListener(event: string, callback: (...args: unknown[]) => void): void;
  }
}
