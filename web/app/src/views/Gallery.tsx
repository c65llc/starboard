// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The gallery (#/gallery), the home a project opens to: a Flows strip, each
// flow with a Walk through link, then one row of screen cards per area in
// starboard.yaml's order (gallery/rows.ts). A card is core's wireframe of
// the screen's first form factor, drawn only once the card comes within a
// viewport of view and cached by what it depends on (gallery/thumbs.ts),
// shown as an <img> of a data: URL as Wireframe.tsx shows one. The cards
// mount a batch a frame, so a project of hundreds never holds the main
// thread, and they are one Tab stop: the arrow keys move between them
// (a roving tabindex, as the app map's screens), Enter opens one.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import type { TargetedFocusEvent, TargetedKeyboardEvent } from "preact";
import type { Flow, Screen } from "@c65llc/starboard-core";

import { Batch } from "../components/Batch.ts";
import { InSidebar } from "../components/Slots.tsx";
import { NewScreen } from "../components/NewScreen.tsx";
import { StatusPills } from "../components/StatusPills.tsx";
import { ThemeSwitcher } from "../components/ThemeSwitcher.tsx";
import { dataUrl } from "../components/Wireframe.tsx";
import { getCore } from "../core.ts";
import { CONFIG_FILE } from "../host/host.ts";
import { galleryRows, isTallDrawing } from "../gallery/rows.ts";
import { configHash, createThumbs, thumbKey } from "../gallery/thumbs.ts";
import { thumbNote } from "../gallery/notes.ts";
import type { Thumbs } from "../gallery/thumbs.ts";
import { neighbour } from "../map/nav.ts";
import { hrefFor } from "../router.ts";
import { registryPath } from "../screens/editor.ts";
import { brokenRegistry, NO_FORM_FACTOR, proposedAnywhere, screensWithErrors } from "../screens/logic.ts";
import { wireframeTheme } from "../state/theme.ts";
import { app } from "../store.ts";
import { shellHost } from "../shell-adapter.ts";
import "./gallery.css";
import "./screens.css";

/** The most cards one frame mounts. */
export const CARD_BATCH = 40;
let cache: Thumbs | undefined;
/** thumbs is the app's one thumbnail cache, kept while the gallery is left and come back to. */
function thumbs(): Thumbs {
  cache ??= createThumbs(getCore());
  return cache;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** The handlers and the lazy loading every card shares; one object for the gallery's life. */
interface Shared {
  onFocus(e: TargetedFocusEvent<HTMLAnchorElement>, id: string): void;
  onKeyDown(e: TargetedKeyboardEvent<HTMLAnchorElement>): void;
  /** near calls fn each time el comes within a viewport of view; the function it returns stops watching. */
  near(el: Element, fn: () => void): () => void;
  /**
   * stop stops watching every card at once: the gallery is going. It runs
   * before the cards unmount, and each card's own stop is then a no-op, so
   * leaving a gallery of hundreds unobserves none of them one by one.
   */
  stop(): void;
}

/** A card's thumbnail: core's drawing, the error drawing it, a placeholder until then, or the note for no form factor. */
function Thumb({ thumb, alt, id }: { thumb: string; alt: string; id: string }) {
  const t = thumbs();
  const [, redraw] = useState(0);
  const now = thumb ? t.get(thumb) : undefined;
  const shown = useRef(now);
  shown.current = now;
  useEffect(() => {
    if (!thumb) return;
    // Results land for a batch at a time: only the cards whose own thumbnail changed render again.
    return t.version.subscribe(() => {
      if (t.get(thumb) !== shown.current) redraw((n) => n + 1);
    });
  }, [thumb, t]);
  if (!thumb) {
    return (
      <span id={id} aria-hidden="true" class="gallery-card__thumb gallery-card__note">
        {NO_FORM_FACTOR}
      </span>
    );
  }
  if (now?.error !== undefined) {
    return (
      <span id={id} aria-hidden="true" class="gallery-card__thumb gallery-card__note gallery-card__note--error">
        {thumbNote(now).lead} <small class="gallery-card__detail">{thumbNote(now).detail}</small>
      </span>
    );
  }
  if (now?.svg !== undefined) {
    return (
      <span id={id} aria-hidden="true" class="gallery-card__thumb" data-tall={isTallDrawing(now.svg) ? "" : undefined}>
        <img class="gallery-card__image" src={dataUrl(now.svg)} alt={alt} />
      </span>
    );
  }
  return <span id={id} aria-hidden="true" class="gallery-card__thumb gallery-card__placeholder" />;
}

interface CardProps {
  screen: Screen;
  /** The thumbnail's key, or "" for a screen on no platform. */
  thumb: string;
  errors: boolean;
  tabStop: boolean;
  shared: Shared;
}

interface CardTextProps {
  screen: Screen;
  errors: boolean;
}

/**
 * A card's text beside its thumbnail. Its own part, so a change of theme,
 * which gives every card a new thumbnail at once, renders none of it again.
 */
class CardText extends Batch<CardTextProps> {
  readonly kind = "cardText";

  render() {
    const { screen: s, errors } = this.props;
    return (
      <>
        {/* The name is the text that follows, as it reads: title, ID, then the status as StatusPills shows it. */}
        <span class="gallery-card__title">{s.title || s.id}</span>{" "}
        <code class="gallery-card__id">{s.id}</code>{" "}
        <span class="gallery-card__pills">
          <StatusPills screen={s} />
          {errors ? (
            <>
              {" "}
              <span class="gallery-card__error">error</span>
            </>
          ) : null}
        </span>
        {shellHost.studio && s.platforms.length ? <span class="gallery-card__coverage">{s.platforms.join(" · ")}</span> : null}
      </>
    );
  }
}

/** One screen's card; it renders again only when one of its props changes. */
class Card extends Batch<CardProps> {
  readonly kind = "card";
  private el: HTMLAnchorElement | null = null;
  private stop: (() => void) | undefined;
  /** The key watch last looked at. */
  private watched: string | undefined;
  private readonly setEl = (el: HTMLAnchorElement | null) => {
    this.el = el;
  };

  private watch(): void {
    this.stop?.();
    this.stop = undefined;
    const { thumb, screen, shared } = this.props;
    this.watched = thumb;
    const formFactor = screen.formFactors[0];
    // A failed call's key is not settled: coming near view again asks for it again.
    if (!this.el || !thumb || !formFactor || thumbs().settled(thumb)) return;
    this.stop = shared.near(this.el, () => thumbs().want(thumb, screen.id, formFactor));
  }
  override componentDidMount(): void {
    super.componentDidMount();
    this.watch();
  }
  override componentDidUpdate(): void {
    super.componentDidUpdate();
    if (this.watched !== this.props.thumb) this.watch();
  }
  override componentWillUnmount(): void {
    this.stop?.();
  }

  render() {
    const { screen: s, thumb, errors, tabStop, shared } = this.props;
    const thumbId = `gallery-thumb-${s.id}`;
    return (
      <li class="gallery-row__item">
        <a
          ref={this.setEl}
          class="gallery-card"
          href={hrefFor({ name: "screens", screen: s.id })}
          data-id={s.id}
          data-proposed={proposedAnywhere(s) ? "true" : "false"}
          data-errors={errors ? "true" : "false"}
          tabIndex={tabStop ? 0 : -1}
          aria-describedby={thumbId}
          onFocus={(e) => shared.onFocus(e, s.id)}
          onKeyDown={(e) => shared.onKeyDown(e)}
        >
          <Thumb thumb={thumb} alt={`Wireframe of ${s.id} on ${s.formFactors[0] ?? ""}`} id={thumbId} />
          <CardText screen={s} errors={errors} />
        </a>
        {shellHost.studio ? (
          <a class="gallery-card__map" href={hrefFor({ name: "map", screen: s.id })}>
            View in Map<span class="visually-hidden">: {s.title || s.id}</span>
          </a>
        ) : null}
      </li>
    );
  }
}

/**
 * The Flows row: one strip that scrolls sideways and never wraps (ruling
 * G4), so however many flows there are the screens stay in view. Its Walk
 * through links are one Tab stop, as the cards are: the arrow keys, Home
 * and End move between them, and Enter opens the walkthrough.
 */
function FlowsRow({ flows }: { flows: Flow[] }) {
  const [active, setActive] = useState<string | undefined>(undefined);
  const strip = useRef<HTMLUListElement>(null);
  const stop = active !== undefined && flows.some((f) => f.id === active) ? active : flows[0]?.id;
  const onKeyDown = (e: TargetedKeyboardEvent<HTMLAnchorElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const all = [...(strip.current?.querySelectorAll<HTMLAnchorElement>("a.gallery-flow__walk") ?? [])];
    const at = all.indexOf(e.currentTarget);
    const to: Record<string, number> = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 };
    const index = to[e.key];
    if (index === undefined) return;
    e.preventDefault();
    all[index]?.focus();
  };
  return (
    <section class="gallery-section" aria-labelledby="gallery-flows">
      <h2 id="gallery-flows" class="gallery-section__title">
        Flows
      </h2>
      {/* Firefox makes a scroller a Tab stop of its own; the links inside are the strip's one stop. */}
      <ul ref={strip} class="gallery-strip" role="list" tabIndex={-1}>
        {flows.map((f) => (
          <li key={f.id} class="gallery-flow">
            <span class="gallery-flow__title">{f.title || f.id}</span>
            <span class="gallery-flow__meta">{plural(f.steps.length, "step")}{shellHost.studio && f.status ? " · " + f.status : null}</span>
            <a
              class="gallery-flow__walk"
              href={hrefFor({ name: "flowWalk", flow: f.id })}
              tabIndex={f.id === stop ? 0 : -1}
              onFocus={() => setActive(f.id)}
              onKeyDown={onKeyDown}
            >
              Walk through<span class="visually-hidden"> {f.title || f.id}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** useMounted is how many of total cards to mount: CARD_BATCH more each frame until all are. */
function useMounted(total: number): number {
  const [mounted, setMounted] = useState(Math.min(total, CARD_BATCH));
  useEffect(() => {
    if (mounted >= total) return;
    const frame = requestAnimationFrame(() => setMounted((m) => Math.min(total, m + CARD_BATCH)));
    return () => cancelAnimationFrame(frame);
  }, [mounted, total]);
  return Math.min(mounted, total);
}

export function Gallery() {
  const model = app.model.value;
  const files = app.files.value;
  const diagnostics = app.lint.value?.diagnostics;
  const [query, setQuery] = useState("");
  // What the theme switcher last said, in the gallery's one live region; typing a filter says the count instead.
  const [themeSaid, setThemeSaid] = useState("");
  const [active, setActive] = useState<string | undefined>(undefined);
  const grid = useRef<HTMLElement>(null);
  const screens = model?.screens;
  const configText = files[CONFIG_FILE] ?? "";
  const config = useMemo(() => configHash(configText), [configText]);

  // A project that links a design system draws in its theme: the theme and the contract's hash are in each key.
  const design = model?.design;
  const contractHash = design?.hash;
  const themeKey = wireframeTheme.key.value;
  const keys = useMemo(() => {
    const out = new Map<string, string>();
    const theme = wireframeTheme.theme.peek();
    for (const s of screens ?? []) {
      const ff = s.formFactors[0];
      out.set(s.id, ff ? thumbKey(s, config, ff, theme, contractHash) : "");
    }
    return out;
    // themeKey stands for the theme: it changes when, and only when, the theme does.
  }, [screens, config, themeKey, contractHash]);
  // Before any card asks for a key, the cache learns the files it draws from, and in what theme, and drops every key no card has now.
  useLayoutEffect(() => {
    thumbs().sync(files, new Set([...keys.values()].filter((k) => k !== "")), wireframeTheme.theme.peek());
  }, [files, keys]);

  const rows = useMemo(() => (model ? galleryRows(model, query) : []), [model, query]);
  const withErrors = useMemo(() => screensWithErrors(diagnostics ?? [], screens ?? []), [diagnostics, screens]);
  const total = rows.reduce((n, r) => n + r.screens.length, 0);
  const mounted = useMounted(total);
  const order = useMemo(() => rows.flatMap((r) => r.screens.map((s) => s.id)), [rows]);
  const tabStop = active !== undefined && order.includes(active) ? active : order[0];

  const shared = useMemo<Shared>(() => {
    const waiting = new Map<Element, () => void>();
    let stopped = false;
    const io =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver(
            (entries) => {
              // Each time a card comes near view, not only the first: a key whose call failed is asked for again.
              for (const e of entries) if (e.isIntersecting) waiting.get(e.target)?.();
            },
            { rootMargin: "100% 0px" },
          )
        : undefined;
    const cardsIn = () => [...(grid.current?.querySelectorAll<HTMLAnchorElement>("a.gallery-card") ?? [])];
    return {
      onFocus(_e, id) {
        setActive(id);
      },
      onKeyDown(e) {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        const all = cardsIn();
        const at = all.indexOf(e.currentTarget);
        let next: HTMLAnchorElement | undefined;
        if (e.key === "ArrowRight") next = all[at + 1];
        else if (e.key === "ArrowLeft") next = all[at - 1];
        else if (e.key === "Home") next = all[0];
        else if (e.key === "End") next = all[all.length - 1];
        else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          const boxes = all.map((el, i) => {
            const r = el.getBoundingClientRect();
            return { node: { id: String(i) }, x: r.left, y: r.top, width: r.width, height: r.height };
          });
          const to = neighbour(boxes, String(at), e.key);
          next = to === undefined ? undefined : all[Number(to)];
        } else return;
        e.preventDefault();
        next?.focus();
      },
      near(el, fn) {
        if (!io) {
          fn();
          return () => undefined;
        }
        waiting.set(el, fn);
        io.observe(el);
        return () => {
          if (stopped) return;
          waiting.delete(el);
          io.unobserve(el);
        };
      },
      stop() {
        stopped = true;
        io?.disconnect();
        waiting.clear();
      },
    };
  }, []);
  // A layout effect's cleanup, so it runs as the gallery unmounts, before its cards do (Preact cleans a component's hooks before its children's).
  useLayoutEffect(() => () => shared.stop(), [shared]);

  const broken = brokenRegistry(model, diagnostics ?? [], registryPath.value);
  const flows = model?.flows ?? [];
  let left = mounted;
  return (
    <main id="main" class="view gallery">
      <div class="gallery__head">
        <h1>Gallery</h1>
      </div>
      <InSidebar>
        <div class="sidebar-filters">
            <ThemeSwitcher design={design} onSay={setThemeSaid} />
            {model && model.screens.length > 0 ? (
              <label class="field gallery__filter">
                <span>Filter screens</span>
                <input type="search" value={query} placeholder={shellHost.studio ? "Screen name or status:proposed" : "trip.  or  status:proposed"} onInput={(e) => {
                    setThemeSaid("");
                    setQuery(e.currentTarget.value);
                  }} />
              </label>
            ) : null}

        </div>
      </InSidebar>
      <p class="visually-hidden" role="status">
        {themeSaid || (query ? `${plural(total, "screen")} ${total === 1 ? "matches" : "match"}` : "")}
      </p>
      {!model ? (
        <p class="view__note">Reading the project…</p>
      ) : broken ? (
        <p class="alert" role="alert">
          screens.yaml does not parse: {broken.message}
          {broken.line ? ` (line ${broken.line})` : ""}. Fix it in the Screens view, then save.
        </p>
      ) : null}
      {flows.length > 0 ? <FlowsRow flows={flows} /> : null}
      {model && model.screens.length === 0 && !broken ? (
        <div class="gallery__empty">
          <p class="view__note">No screens yet: add one with New screen.</p>
          <NewScreen model={model} />
        </div>
      ) : null}
      {model && model.screens.length > 0 && total === 0 ? <p class="view__note">No screens match the filter.</p> : null}
      <section ref={grid} class="gallery__screens" aria-label="Screens">
        {rows.map((row, i) => {
          if (left <= 0) return null;
          const shown = row.screens.slice(0, left);
          left -= shown.length;
          // By the row's place, not its name: an area may have spaces, which aria-labelledby reads as a list of IDs.
          const heading = `gallery-area-${i}`;
          return (
            <section key={row.named ? `area:${row.area}` : "none"} class="gallery-section" aria-labelledby={heading}>
              <h2 id={heading} class={`gallery-section__title${row.named ? "" : " gallery-section__title--none"}`}>
                {row.named ? row.area : "(no area)"}
              </h2>
              <ul class="gallery-row" role="list">
                {shown.map((s) => (
                  <Card
                    key={s.id}
                    screen={s}
                    thumb={keys.get(s.id) ?? ""}
                    errors={withErrors.has(s.id)}
                    tabStop={s.id === tabStop}
                    shared={shared}
                  />
                ))}
              </ul>
            </section>
          );
        })}
      </section>
    </main>
  );
}
