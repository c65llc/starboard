// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// What is selected on the flow canvas, as fields: a move (what it uses,
// where it goes, when), or a card (the screen and its state, or the words
// of a moment), with what a drag does as buttons; and the flow's own fields
// when nothing is.

import type { Flow, FlowPath, FlowStop, Model, Screen } from "@c65llc/starboard-core";

import { addMove, linkOffers, momentStop, placeAt, regionChoices, regionTitle, removeMove, removePlace, replaceStop, screenStop, setMove, shiftMove, stopKey, titleOf } from "../flows/path.ts";
import type { FlowSelection } from "../flows/path.ts";
import type { FlowSession } from "../flows/session.ts";
import { hrefFor } from "../router.ts";
import { Select, TextField } from "./Fields.tsx";
import { FlowFields } from "./FlowFields.tsx";

interface Props {
  session: FlowSession;
  flow: Flow;
  model: Model;
  path: FlowPath;
  screens: ReadonlyMap<string, Screen>;
  selection: FlowSelection | null;
  select(selection: FlowSelection | null): void;
  change(path: FlowPath): void;
}

type Selected = Pick<Props, "path" | "screens" | "select" | "change">;

/** stopFrom is the stop a key of the "Goes to" list stands for. */
function stopFrom(path: FlowPath, key: string): FlowStop {
  const place = placeAt(path, key);
  return place ?? screenStop(key.slice(1));
}

function MoveFields({ at, path, screens, select, change }: Selected & { at: { key: string; move: number } }) {
  const place = placeAt(path, at.key);
  const move = place?.moves[at.move];
  if (!place || !move) return null;
  const regions = regionChoices(place, screens);
  const inFlow = path.places.map((p) => ({ value: stopKey(p), label: titleOf(p, screens) }));
  const others = [...screens.values()].map((s) => ({ value: stopKey(screenStop(s.id)), label: s.title || s.id })).filter((o) => !placeAt(path, o.value));
  const shift = (by: 1 | -1) => {
    change(shiftMove(path, at, by));
    select({ key: at.key, move: at.move + by });
  };
  return (
    <section class="flow-inspector__part" aria-labelledby="flow-move-title">
      <h2 id="flow-move-title">Move from {titleOf(place, screens)}</h2>
      {place.screen ? <Select label="Uses" value={move.region} options={[{ value: "", label: "Nothing in particular" }, ...regions]} commit={(region) => change(setMove(path, at, { region }))} /> : null}
      <Select label="Goes to" value={stopKey(move.to)} options={[...inFlow, ...others]} commit={(key) => change(setMove(path, at, { to: stopFrom(path, key) }))} />
      <TextField key={`${at.key} ${at.move}`} label="Only when" value={move.when} placeholder="the code is valid" hint="Leave empty when it always goes there." commit={(when) => change(setMove(path, at, { when: when.replace(/\s+/g, " ") }))} />
      <div class="flow-inspector__actions">
        <button type="button" class="button button--small" disabled={at.move === 0} onClick={() => shift(-1)}>
          Move up
        </button>
        <button type="button" class="button button--small" disabled={at.move === place.moves.length - 1} onClick={() => shift(1)}>
          Move down
        </button>
        <button
          type="button"
          class="button button--small button--danger"
          onClick={() => {
            change(removeMove(path, at));
            select({ key: at.key });
          }}
        >
          Remove move
        </button>
      </div>
    </section>
  );
}

function PlaceFields({ at, path, screens, select, change, entry, start }: Selected & { at: string; entry: string; start(screen: string): void }) {
  const place = placeAt(path, at);
  if (!place) return null;
  const screen = screens.get(place.screen);
  const offers = linkOffers(place, screens);
  /** become makes the card another stop, and keeps it selected. */
  const become = (stop: FlowStop) => {
    change(replaceStop(path, at, stop));
    select({ key: stopKey(stop) });
  };
  const isTaken = (stop: FlowStop) => stopKey(stop) !== at && placeAt(path, stopKey(stop)) !== undefined;
  return (
    <section class="flow-inspector__part" aria-labelledby="flow-place-title">
      <h2 id="flow-place-title">{place.moment ? "Something that is not a screen" : titleOf(place, screens)}</h2>
      {place.moment ? (
        <TextField
          key={at}
          label="What happens"
          value={place.moment}
          required
          check={(words) => (isTaken(momentStop(words.replace(/\s+/g, " "))) ? "The flow has a card with these words already: use other words, or lead the move there." : undefined)}
          commit={(words) => become(momentStop(words.replace(/\s+/g, " ")))}
        />
      ) : (
        <p class="flow-inspector__ref">
          <code>{at}</code>
          {screen ? <a href={hrefFor({ name: "screens", screen: place.screen })}>Open the screen</a> : null}
        </p>
      )}
      {!place.moment && !screen ? <p class="flow-inspector__note">This project has no screen {place.screen}. Remove the card, or add the screen.</p> : null}
      {screen && screen.states.length > 0 ? (
        <Select
          label="State"
          value={place.state}
          options={[{ value: "", label: "Any" }, ...screen.states.filter((state) => !isTaken(screenStop(place.screen, state)))]}
          commit={(state) => become(screenStop(place.screen, state))}
        />
      ) : null}
      {offers.length > 0 ? (
        <div class="flow-inspector__offers">
          <h3>Add a link this screen has</h3>
          {offers.map((o) => (
            <button
              key={`${o.region} ${o.to}`}
              type="button"
              class="button button--small"
              onClick={() => {
                change(addMove(path, at, screenStop(o.to), o.region));
                select({ key: at, move: place.moves.length });
              }}
            >
              “{regionTitle(place, o.region, screens)}” to {titleOf(screenStop(o.to), screens)}
            </button>
          ))}
        </div>
      ) : null}
      <div class="flow-inspector__actions">
        {screen && place.screen !== entry ? (
          <button type="button" class="button button--small" onClick={() => start(place.screen)}>
            Start the flow here
          </button>
        ) : null}
        <button
          type="button"
          class="button button--small button--danger"
          onClick={() => {
            change(removePlace(path, at));
            select(null);
          }}
        >
          Remove from the flow
        </button>
      </div>
    </section>
  );
}

export function FlowInspector({ session, flow, model, path, screens, selection, select, change }: Props) {
  const shared = { path, screens, select, change };
  const place = selection ? placeAt(path, selection.key) : undefined;
  const move = place && selection?.move !== undefined && place.moves[selection.move] ? { key: selection.key, move: selection.move } : undefined;
  return (
    <aside class="flow-inspector" aria-label="Inspector">
      {move ? <MoveFields at={move} {...shared} /> : null}
      {place && !move ? <PlaceFields at={stopKey(place)} entry={flow.entry} start={(screen) => session.setMeta("entry", screen, "now")} {...shared} /> : null}
      {place ? null : (
        <section class="flow-inspector__part" aria-labelledby="flow-fields-title">
          <h2 id="flow-fields-title">Flow</h2>
          <FlowFields session={session} flow={flow} model={model} />
          {flow.hasSections ? <p class="flow-inspector__note">Select a card or a line to edit it.</p> : null}
        </section>
      )}
    </aside>
  );
}
