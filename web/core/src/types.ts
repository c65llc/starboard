// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The values core returns, field for field as the Go package
// github.com/c65llc/starboard/core marshals them (its JSON tags are the
// source of truth; keep this file in step with core/*.go and
// internal/diag). Lists and maps are never null; a field Go tags
// omitempty is optional here.

/** A project: file contents keyed by project-relative slash path. */
export type Files = Record<string, string>;

/** How serious a finding is. "off" never appears in results. */
export type Severity = "error" | "warn" | "off";

/** internal/diag.Fix: how to clear a finding. */
export interface Fix {
  description: string;
}

/** internal/diag.Diagnostic: one finding. */
export interface Diagnostic {
  rule: string;
  severity: Severity;
  file: string;
  /** Where in the file, such as "screens.home.layout[1]", or "". */
  path: string;
  /** 1-based; absent when the finding is about the whole file. */
  line?: number;
  message: string;
  fix?: Fix;
  /** The rule's documentation page, https://starboard.uijig.com/rules/<rule>/; lint sets it on every finding. */
  docs?: string;
}

/** core.LintResult. passed is the CLI's exit status: no errors and, when strict, no warnings. */
export interface LintResult {
  diagnostics: Diagnostic[];
  errors: number;
  warnings: number;
  passed: boolean;
}

/** core.FixResult: what `starboard lint --fix` would write and remove. */
export interface FixResult {
  write: Record<string, string>;
  remove: string[];
}

/** core.Ruling: a live Gantry ruling that cites one of the project's screens. */
export interface Ruling {
  id: string;
  noun: string;
  status: string;
  cites: RulingCitation[];
}

/** core.RulingCitation: a screen a ruling cites, and the regions of it the ruling names. */
export interface RulingCitation {
  screen: string;
  regions: string[];
}

/** core.ModelResult: the screens in registry order, the flows in file order, and the vocabularies the editor offers. */
export interface Model {
  screens: Screen[];
  flows: Flow[];
  /** The configured areas, in config order. */
  areas: string[];
  /** The form of a screen ID, as a regular expression (registry.IDPattern). */
  idPattern: string;
  /**
   * Finds references, as a regular expression (internal/flows.RefPattern):
   * group 1 is what precedes the @, 2 the screen ID, 3 the region.
   */
  refPattern: string;
  /** The form of a new flow's ID, its file's stem (flows.IDPattern). */
  flowIdPattern: string;
  /** The front matter keys a flow may set (flows.Keys), in the order a new flow writes them. */
  flowKeys: string[];
  /** Every region kind, sorted. */
  kinds: string[];
  /** Every screen presentation, sorted. */
  presentations: string[];
  /** The live Gantry rulings that cite a screen, by noun; absent when there are none. */
  rulings?: Ruling[];
  /** The linked design system; absent when starboard.yaml has no design key. */
  design?: DesignInfo;
  /** The widgets screens.yaml defines, in file order, then the extended base's (base set), in its order. */
  widgets: Widget[];
  /** The base starboard.yaml extends; absent when it extends none or the base did not load. */
  base?: BaseInfo;
  /** The roles a region's style may give a token, sorted (registry.StyleRoles). */
  styleRoles: string[];
  /** Every region kind, grouped, in the reference's order (registry.KindGroups). */
  kindInfo: KindInfo[];
  /** The configured platforms, in config order; absent, like the three below, from models made before it existed. */
  platforms?: string[];
  /** The form factors the platforms are drawn at, each once, in config order. */
  formFactors?: string[];
  /** The triggers an interaction may have that take no argument, sorted (registry.Triggers). */
  triggers?: string[];
  /** What an interaction may do, sorted (registry.Actions). */
  actions?: InteractionAction[];
}

/** core.Action: one action and the field it needs: a screen (to), a state, a region (target), or none (""). */
export interface InteractionAction {
  action: string;
  needs: string;
}

/** core.KindInfo: one region kind for an editor's library. */
export interface KindInfo {
  kind: string;
  /** The group's key (layout, navigation, content, controls) and its name. */
  group: string;
  groupLabel: string;
  /** What the kind is, in one sentence: its reference section's first. */
  summary: string;
  /** It holds children (a column, row, section or bar). */
  container: boolean;
  /** It holds items (tabs, nav or menu). */
  nav: boolean;
}

/** core.Widget: a reusable region tree that screens place as instances. */
export interface Widget {
  id: string;
  title: string;
  purpose: string;
  /** The Airframe widget its tokens were declared as, or "". */
  tokens: string;
  /** The implementing Storybook story ID, when authored. */
  story?: string;
  /**
   * The name of the extended base the widget comes from (extends in
   * starboard.yaml), or "" for the project's own. A base widget is
   * read-only: edit refuses it, and its line is in the base's screens.yaml.
   */
  base: string;
  /** Exactly one root region; paths read "layout[0]...", as a screen's do. */
  layout: Region[];
  line: number;
}

/** core.BaseInfo: the base a project extends, read from its vendored copy. */
export interface BaseInfo {
  name: string;
  repo: string;
  commit: string;
  /** The base's folder in its repository, "" for the root. */
  path: string;
  /** The vendored copy it was read from (.starboard/base/<name>), "" when read from git. */
  vendored: string;
  /** "sha256:" and the digest of the base's files. */
  digest: string;
}

/** core.SetFields: what an instance changes on one of its widget's regions. */
export interface SetFields {
  label?: string;
  to?: string;
  /** Replaces the params of the widget region's link, such as { event: "standup" }. */
  params?: Record<string, string>;
  /** YAML scalar literals preserving parameter types/values for source-valued edits. */
  paramsSource?: Record<string, string>;
}

/** design.Axis: one mode axis of a design system's contract, e.g. appearance: light | dark. */
export interface DesignAxis {
  name: string;
  values: string[];
  /** The value an axis a theme does not name takes. */
  base: string;
}

/**
 * core.DesignInfo: a linked design system. contract is the project path of
 * its token contract, "" when it could not be located, so read it only when
 * ok. hash changes when the contract's bytes do ("" when unreadable).
 */
export interface DesignInfo {
  path: string;
  contract: string;
  hash: string;
  axes: DesignAxis[];
  /** The widget IDs the contract declared tokens for (airframe widget declare), sorted; none when not ok. */
  widgets: string[];
  ok: boolean;
}

/**
 * core.Theme: how to draw in the design system's tokens. modes names a value
 * per axis; an axis it leaves out, or names a stale value of, takes its base.
 */
export interface Theme {
  modes: Record<string, string>;
}

/** core.Screen. */
export interface Screen {
  /** Authored metadata; absent fields inherit schema defaults. */
  properties?: Record<string, unknown>;
  id: string;
  title: string;
  area: string;
  purpose: string;
  presentation: string;
  /** Status on each of platforms. */
  status: Record<string, string>;
  /** The configured platforms the screen is on, in config order. */
  platforms: string[];
  formFactors: string[];
  /** The screen's states, as declared; the first is the one it opens in, which the wireframe draws. */
  states: string[];
  /** The form factors it is drawn on for each of platforms; absent from models made before it existed. */
  platformFormFactors?: Record<string, string[]>;
  layout: Region[];
  /** Per-form-factor layout overrides. */
  layouts: Record<string, Region[]>;
  /** The navigation edges of the default layout and every override. */
  edges: Edge[];
  /** Implementation files by platform, as written. */
  files: Record<string, string[]>;
  /** The line of the screen's ID in screens.yaml. */
  line: number;
}

/** core.Region: one node of a layout tree. */
/** core.Position: where a child of a freeform sits, in pixels; width and height absent when not written. */
export interface Position {
  x: number;
  y: number;
  width?: number;
  height?: number;
}

export interface Region {
  name: string;
  kind: string;
  label: string;
  to: string;
  /** What the link opens its screen with, such as { category: "terrain" }; absent when unset. */
  params?: Record<string, string>;
  /** YAML scalar literals preserving parameter types/values for source-valued edits. */
  paramsSource?: Record<string, string>;
  requires: string;
  status: string;
  platformNote: string;
  /** The screen states the region shows in, as written; absent when it shows in every state. */
  in?: string[];
  /** What happens when a person acts on the region, besides following its to; absent when none. */
  on?: Interaction[];
  /** The transition token that carries the region's to, as written ("@token:checkout-push"); absent when unset. */
  transition?: string;
  /** Effective Storybook story ID, including widget inheritance. */
  story?: string;
  /** As written: pixels such as "240", a fraction such as "1/3", or "". */
  width: string;
  /** A grid's column count as written; absent when unset (the grid draws 2). */
  columns?: number;
  /** A container's children across its axis: start, center, end or stretch; absent when unset (stretch). */
  align?: string;
  /** A container's children along its axis: start, center, end or space-between; absent when unset (start). */
  justify?: string;
  /** A container's padding in pixels; absent when unset (the style's). */
  padding?: number;
  /** The pixels between a container's children; absent when unset (the style's). */
  gap?: number;
  /** A freeform child's place in pixels; absent for any other region. */
  position?: Position;
  /** Paint role to token path, such as { surface: "color.surface.raised" }; {} when unstyled. */
  style: Record<string, string>;
  /** The widget this region is an instance of, or "". */
  widget: string;
  /** The widget whose instance this region sits inside, or ""; such a region is edited through its widget. */
  inWidget: string;
  /** Authored instance values, separately from the expanded region; missing fields inherit the definition. */
  instanceProperties?: InstanceProperties;
  /** An instance's per-region overrides, keyed by the widget's region names; {} otherwise. */
  set: Record<string, SetFields>;
  children: Region[];
  item: Region | null;
  empty: EmptyState | null;
  items: NavItem[];
  /** Locates the region below its screen, such as "layout[1].item"; EditOp.path takes it. */
  path: string;
  line: number;
}

/** core.InstanceProperties: only values explicitly set on a widget instance. */
export interface InstanceProperties {
  requires?: string;
  status?: string;
  platformNote?: string;
  story?: string;
  width?: string;
  position?: Position;
  in?: string[];
  on?: Interaction[];
}

/** core.EmptyState: a list's empty state. */
export interface EmptyState {
  label: string;
}

/** core.NavItem: one entry of a tabs, nav or menu region. */
export interface NavItem {
  label: string;
  to: string;
  /** What the link opens its screen with; absent when unset. */
  params?: Record<string, string>;
  /** YAML scalar literals preserving parameter types/values for source-valued edits. */
  paramsSource?: Record<string, string>;
  requires: string;
  status: string;
  /** What happens when a person acts on the item, besides following its to; absent when none. */
  on?: Interaction[];
  /** The transition token that carries the item's to, as written; absent when unset. */
  transition?: string;
  path: string;
  line: number;
}

/** core.Interaction: one on entry. action is navigate when the entry has a to and no action. */
export interface Interaction {
  trigger: string;
  action: string;
  /** navigate and open: the screen it leads to. */
  to?: string;
  /** set-state: the state it sets; navigate and open: the state the screen opens in. */
  state?: string;
  /** reveal and scroll-to: the region it acts on. */
  target?: string;
  /** The transition token that carries the change, as written ("@token:sheet-enter"); absent when unset. */
  transition?: string;
  line: number;
}

/** core.Edge: one navigation from a screen. */
export interface Edge {
  from: string;
  to: string;
  region: string;
  path: string;
  line: number;
}

/**
 * core.Flow: one flow document. id is the flow file's stem (not its front
 * matter id, which lint's flow-id-mismatch keeps equal to it); it is the
 * key walkthrough and the setFlowMeta and writeFlowBody edits take.
 */
export interface Flow {
  id: string;
  file: string;
  title: string;
  status: string;
  entry: string;
  /** The front matter's id, which lint keeps equal to id. */
  frontMatterId: string;
  actors: string[];
  platforms: string[];
  steps: FlowStep[];
  /**
   * Every screen the flow names: its entry, then each reference's (prose,
   * steps, branches, diagram), each once, in document order. A screen is
   * "used in" the flows naming it here, as in the CLI's catalog.
   */
  screens: string[];
  /**
   * Whether the flow is in sections. False for the older format, with a
   * Mermaid diagram and a Steps heading, which migrateFlow rewrites; its
   * description and path are empty.
   */
  hasSections: boolean;
  /** The first section, in Markdown. */
  description: string;
  path: FlowPath;
}

/** flows.Stop: a screen, in one of its states or "", or a moment, words for something that is not a screen. The others are "". */
export interface FlowStop {
  screen: string;
  state: string;
  moment: string;
}

/** flows.Move: one way on from a place, by region ("" for none in particular), always or only when. */
export interface FlowMove {
  region: string;
  to: FlowStop;
  when: string;
  /** The // lines above the move, and the // text after it, without the slashes. */
  comments: string[];
  note: string;
  line: number;
}

/** flows.Place: a stop and the moves that leave it. line is 0 for a place the path only points at. */
export interface FlowPlace extends FlowStop {
  moves: FlowMove[];
  comments: string[];
  note: string;
  line: number;
}

/** flows.Path: every place in the flow, in the order the file first names them; what setFlowPath takes. */
export interface FlowPath {
  places: FlowPlace[];
  /** The // lines after the last place. */
  comments: string[];
}

/** core.FlowStep: screen and state are the step's first reference's, or "", and region is the first region the step names on that screen. */
export interface FlowStep {
  number: number;
  text: string;
  screen: string;
  region: string;
  /** The screen state the reference names after ~, or "". */
  state: string;
  branches: string[];
  /** The fenced blocks under the step, fences included, or "". */
  code: string;
  line: number;
}

/** design.Transition: a transition token's value as Play animates it, in milliseconds, with a cubic Bézier's x1, y1, x2, y2. */
export interface Transition {
  duration: number;
  delay: number;
  easing: [number, number, number, number];
}

/** core.Motion: what Play animates with. */
export interface Motion {
  /** The design system's transition tokens, resolved, by token name. */
  transitions: Record<string, Transition>;
  /** design.transitions: the token each presentation uses when a link names none. */
  defaults: Record<string, string>;
  /** Whether the design system has a reduced value on its motion axis. */
  hasReduced: boolean;
  /** The design system's duration tokens, resolved, in milliseconds by token name: the delays of after: triggers that name one. */
  durations: Record<string, number>;
  /** Why each transition or duration token was left out, one message per token; a link naming one cuts, an after: trigger naming one never fires. */
  problems: string[];
}

/** core.Walk: a flow as a storyboard. */
export interface Walk {
  steps: WalkStep[];
}

/** core.WalkStep. svg is "" when the step has no reference or its screen is not registered. */
export interface WalkStep {
  number: number;
  text: string;
  screen: string;
  region: string;
  /** The state the wireframe draws the screen in, or "" for its first state. */
  state: string;
  presentation: string;
  /** The next step's screen, or "". */
  next: string;
  branches: string[];
  svg: string;
}

/** The operations core.EditOp knows; see its Go doc for each one's fields. */
export type EditOpName =
  | "set"
  | "addScreen"
  | "removeScreen"
  | "renameScreen"
  | "renameRegion"
  | "insertRegion"
  | "removeRegion"
  | "moveRegion"
  | "moveRegionTo"
  | "setFlowMeta"
  | "writeFlowBody"
  | "setFlowDescription"
  | "setFlowPath"
  | "setFlowSteps"
  | "migrateFlow"
  | "addFlow"
  | "removeFlow"
  | "addWidget"
  | "removeWidget"
  | "generate";

/** core.EditOp. Fields an op does not use may be left out. */
export interface EditOp {
  /** One safe YAML value for set/insertRegion; mutually exclusive with non-null value. */
  valueSource?: string;
  op: EditOpName;
  screen?: string;
  /** A region path as Model gives it, such as "layout[2].children[0]". */
  path?: string;
  /** May be dotted, such as "status.web". */
  key?: string;
  /** Any JSON value; null removes the key. */
  value?: unknown;
  index?: number;
  /**
   * moveRegionTo: the list to move into, as insertRegion's path: "", "layouts.<formFactor>" or a container region's path.
   * renameScreen: the screen's new ID. renameRegion: the new name of the region at path.
   */
  to?: string;
  /** A flow file's stem, as Flow.id. */
  flow?: string;
  /** A widget's ID: addWidget and removeWidget name it, and the region ops edit its layout instead of a screen's. */
  widget?: string;
}

/** core.EditResult: the files the edit changed, formatted, the ones it removes (a removed flow, and the generated files a generate op found obsolete), and the lint of the result. */
export interface EditResult {
  files: Record<string, string>;
  removed?: string[];
  diagnostics: Diagnostic[];
}

/**
 * core.ScopeResult: which of a folder's files the project uses. A host
 * reads starboard.yaml, every file under content, and read in full; the
 * files in present are only checked for existence, so a host may give them
 * as "". read and present are sorted and leave out starboard.yaml and the
 * content root.
 *
 * walk and named say where those files can be, so a host lists no more of
 * the folder than that: every file under each directory in walk ("." is
 * the whole folder), and each path in named that is a file (named outside
 * walk, whether or not it exists). Both are sorted; walk is ["."] whenever
 * the project can reach anywhere, and both are empty when starboard.yaml
 * does not parse (the CLI then reads nothing else).
 */
export interface ScopeResult {
  content: string;
  read: string[];
  present: string[];
  walk: string[];
  named: string[];
  /** Those of read and walk the project does without: one that fails to read is left out. Absent with none. */
  optional?: string[];
}

/** core.RenderReq: one wireframe to draw; "" formFactor is the screen's first. */
export interface RenderReq {
  screen: string;
  formFactor: string;
  /** One of the screen's states; omitted or "" is its first. */
  state?: string;
}

/** render.Box: one region's YAML path and bounds in the SVG's own coordinates. */
export interface RegionBox {
  path: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** The direction a container lays its children out in ("grid": left to right in lines that wrap); "" for a kind that holds no children. */
  axis: "column" | "row" | "grid" | "";
  /** False when the region is clipped away entirely; its rect is then zero. */
  shown: boolean;
}

/**
 * core.Layout: render's svg with its size, the area its layout is laid out
 * in (root), and each region's box in layout order.
 */
export interface RenderLayout {
  svg: string;
  width: number;
  height: number;
  root: RegionBox;
  regions: RegionBox[];
  /** The colour the wireframe is filled with: #RRGGBB, or #RRGGBBAA below full opacity, in lower case. */
  surface: string;
}

/**
 * core.RenderResult: the request's screen and formFactor, and its svg, or,
 * when the screen could not be drawn, error (the message render would
 * throw) with an empty svg. error is "" when the screen drew.
 */
export interface RenderResult {
  screen: string;
  formFactor: string;
  /** The request's state, when it named one. */
  state?: string;
  svg: string;
  error: string;
}

/** One tool the agent chat panel offers a model (internal/mcp AgentTool): the MCP server's own. */
export interface AgentTool {
  name: string;
  title: string;
  description: string;
  /** The JSON Schema of the tool's arguments. */
  inputSchema: Record<string, unknown>;
  /** The tool changes files; its changes are proposals the user applies. */
  writes: boolean;
}

/** What the panel tells a model: the server's instructions, the fence rule and the tools. */
export interface AgentCatalog {
  instructions: string;
  fenceRule: string;
  tools: AgentTool[];
}

/** One item of an MCP tool result: text, or an image as base64 data. */
export interface AgentContent {
  type: "text" | "image";
  text?: string;
  data?: string;
  mimeType?: string;
}

/**
 * One tool call run on the files the page holds: the MCP result the model
 * sees and the files the call would change (null: removed). Nothing is
 * written; the panel shows the changes for the user to apply.
 */
export interface AgentResult {
  content: AgentContent[];
  isError: boolean;
  changes: Record<string, string | null>;
  /** The call's audit line, as the MCP server logs one. */
  audit?: string;
}

/** Validated contributing token names; direct bindings have exactly one source. */
export interface SceneTokenBinding {
  sources: string[];
  direct: boolean;
}

/** Authored intent; resolved bounds remain authoritative for captions and static previews. */
export interface SceneLayout {
  /** Content offsets include the caption strip before kind-specific decorations. */
  insets: { top: number; right: number; bottom: number; left: number };
  mode: "vertical" | "horizontal" | "grid" | "none";
  wrap: boolean;
  clip: boolean;
  columns: number;
  padding: number;
  gap: number;
  align: "stretch" | "start" | "center" | "end";
  /** Empty retains omitted justification and default sharing of horizontal width. */
  justify: "" | "start" | "center" | "end" | "space-between";
  width: { mode: "auto" | "fixed" | "fraction"; value: number };
  note: string;
}

/** Resolved paint; bindings separately distinguish direct tokens from derived finishes. */
export interface ScenePaint {
  surface: string;
  fill: string;
  stroke: string;
  label: string;
  name: string;
  font: string;
  nameFont: string;
  textSize: number;
  nameSize: number;
  radius: number;
  centered: boolean;
  weight: string;
  dashed: boolean;
}

/** One authored region; widget instances keep an ID and overrides without inlining their definition. */
export interface SceneRegion {
  bindings: Record<string, SceneTokenBinding>;
  name: string;
  kind: string;
  label: string;
  to: string;
  params?: Record<string, string>;
  requires: string;
  status: string;
  platformNote: string;
  path: string;
  line: number;
  isCollapsed: boolean;
  bounds: RegionBox;
  layout: SceneLayout;
  position?: Position;
  paint: ScenePaint;
  widget: string;
  set: Record<string, Pick<SetFields, "label" | "to" | "params">>;
  children: SceneRegion[];
  item: SceneRegion | null;
  items: Pick<NavItem, "label" | "to" | "params" | "requires" | "status" | "path" | "line">[];
  empty: EmptyState | null;
}

/** Version 1 screen or widget output, matching schema/v1/scene.json. */
export interface SceneDocument {
  modes: Record<string, string>;
  bindings: Record<string, SceneTokenBinding>;
  version: 1;
  screen: string;
  widget: string;
  formFactor: string;
  title: string;
  area: string;
  presentation: string;
  width: number;
  height: number;
  surface: string;
  root: RegionBox;
  regions: SceneRegion[];
}
