export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Caches canvas layout geometry from resize() and lazily falls back to a live
 * read only when the cached width or height is non-positive.
 */
export class CachedCanvasRect {
  public left = 0;
  public top = 0;
  public width = 0;
  public height = 0;

  public refresh(readRect: () => RectLike): this {
    const r = readRect();
    this.left = r.left;
    this.top = r.top;
    this.width = r.width;
    this.height = r.height;
    return this;
  }

  public get(readRect: () => RectLike): this | null {
    if (this.width <= 0 || this.height <= 0) {
      this.refresh(readRect);
    }
    return this.width > 0 && this.height > 0 ? this : null;
  }
}

export interface HoverStation {
  id: string;
  name: string;
}

export interface HoverPickResult {
  station?: HoverStation;
}

export interface HoverTooltipElement {
  hidden: boolean | string;
  innerHTML: string;
  style: { left: string; top: string };
  isConnected?: boolean;
}

export interface HoverCursorTarget {
  style: { cursor: string };
}

export interface OfficeHoverFlushOptions {
  started: boolean;
  modalOpen: boolean;
  openingActive: boolean;
  viewportWidth: number;
  viewportHeight: number;
  pick: (clientX: number, clientY: number) => HoverPickResult | null;
  setHoverStation: (id: string) => void;
  getTooltip: () => HoverTooltipElement | null;
  cursorTarget: HoverCursorTarget;
  renderContent: (station: HoverStation) => string;
}

/**
 * Coalesces raw pointermove events into at most one pick() per animation frame
 * and dirty-checks tooltip DOM and cursor writes to avoid layout thrashing.
 */
export class OfficeHoverController {
  private pendingX = 0;
  private pendingY = 0;
  private hasPending = false;
  private tooltipEl: HoverTooltipElement | null = null;
  private lastStationId = '';
  private lastHidden: boolean | null = null;
  private lastCursor: string | null = null;
  private lastLeft = '';
  private lastTop = '';
  private lastHoverId = '';

  public queue(clientX: number, clientY: number): void {
    this.pendingX = clientX;
    this.pendingY = clientY;
    this.hasPending = true;
  }

  public clear(
    setHoverStation: (id: string) => void,
    getTooltip: () => HoverTooltipElement | null,
    cursorTarget?: HoverCursorTarget,
  ): void {
    this.hasPending = false;
    if (this.lastHoverId !== '') {
      this.lastHoverId = '';
      setHoverStation('');
    }
    const el = this.resolveTooltip(getTooltip);
    if (el && this.lastHidden !== true) {
      el.hidden = true;
      this.lastHidden = true;
    }
    if (cursorTarget && this.lastCursor !== 'default') {
      cursorTarget.style.cursor = 'default';
      this.lastCursor = 'default';
    }
  }

  public flush(options: OfficeHoverFlushOptions): boolean {
    if (!options.started || options.modalOpen || options.openingActive) {
      this.clear(options.setHoverStation, options.getTooltip, options.cursorTarget);
      return false;
    }
    if (!this.hasPending) return false;
    this.hasPending = false;
    const x = this.pendingX;
    const y = this.pendingY;
    const target = options.pick(x, y);
    const station = target?.station;
    const hoverId = station?.id ?? '';
    if (hoverId !== this.lastHoverId) {
      this.lastHoverId = hoverId;
      options.setHoverStation(hoverId);
    }
    const el = this.resolveTooltip(options.getTooltip);
    if (station) {
      if (el) {
        if (this.lastHidden !== false) {
          el.hidden = false;
          this.lastHidden = false;
        }
        if (this.lastStationId !== station.id) {
          el.innerHTML = options.renderContent(station);
          this.lastStationId = station.id;
        }
        const left = `${Math.min(options.viewportWidth - 190, x + 16)}px`;
        const top = `${Math.min(options.viewportHeight - 100, y - 42)}px`;
        if (this.lastLeft !== left) {
          el.style.left = left;
          this.lastLeft = left;
        }
        if (this.lastTop !== top) {
          el.style.top = top;
          this.lastTop = top;
        }
      }
      if (this.lastCursor !== 'pointer') {
        options.cursorTarget.style.cursor = 'pointer';
        this.lastCursor = 'pointer';
      }
    } else {
      if (el && this.lastHidden !== true) {
        el.hidden = true;
        this.lastHidden = true;
      }
      if (this.lastCursor !== 'default') {
        options.cursorTarget.style.cursor = 'default';
        this.lastCursor = 'default';
      }
    }
    return true;
  }

  private resolveTooltip(getTooltip: () => HoverTooltipElement | null): HoverTooltipElement | null {
    if (this.tooltipEl && this.tooltipEl.isConnected !== false) {
      return this.tooltipEl;
    }
    const next = getTooltip();
    if (next !== this.tooltipEl) {
      this.tooltipEl = next;
      this.lastStationId = '';
      this.lastHidden = null;
      this.lastLeft = '';
      this.lastTop = '';
    }
    return this.tooltipEl;
  }
}

export interface StudioBuildCursor {
  col: number;
  row: number;
}

export interface StudioTilePick {
  col: number;
  row: number;
}

/**
 * Coalesces raw build-mode pointermove events into at most one scene.pick() per
 * animation frame and skips ghost/BFS updates when the hovered tile is unchanged.
 */
export class StudioBuildHoverController {
  private pendingX = 0;
  private pendingY = 0;
  private hasPending = false;

  public queue(clientX: number, clientY: number): void {
    this.pendingX = clientX;
    this.pendingY = clientY;
    this.hasPending = true;
  }

  public clear(): void {
    this.hasPending = false;
  }

  public flush(
    activeBuild: StudioBuildCursor | null,
    blocked: boolean,
    pick: (clientX: number, clientY: number) => StudioTilePick | null,
    onTileChange: () => void,
  ): boolean {
    if (!activeBuild || blocked) {
      this.hasPending = false;
      return false;
    }
    if (!this.hasPending) return false;
    this.hasPending = false;
    const hit = pick(this.pendingX, this.pendingY);
    if (!hit) return false;
    if (hit.col === activeBuild.col && hit.row === activeBuild.row) return false;
    activeBuild.col = hit.col;
    activeBuild.row = hit.row;
    onTileChange();
    return true;
  }
}
