// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Interactions in words: what a person does, and what follows. The
// inspector's menus and Play say the same thing the same way.

const TRIGGERS: Readonly<Record<string, string>> = {
  tap: "Tap",
  "long-press": "Long press",
  hover: "Hover",
  focus: "Focus",
  "swipe-left": "Swipe left",
  "swipe-right": "Swipe right",
  "swipe-up": "Swipe up",
  "swipe-down": "Swipe down",
  drag: "Drag",
  "scroll-past": "Scroll past",
};

const ACTIONS: Readonly<Record<string, string>> = {
  navigate: "Go to a screen",
  open: "Open a screen over this one",
  back: "Go back",
  dismiss: "Dismiss this screen",
  toggle: "Turn on or off",
  "set-state": "Change this screen's state",
  reveal: "Reveal a region",
  "scroll-to": "Scroll to a region",
};

/** spaced is a hyphenated or dotted name in words: "motion.duration-long" is "motion duration long". */
const spaced = (name: string): string => name.replace(/[-.]+/g, " ");

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** keyWords is a key combination as a keyboard says it: "cmd+k" is "Cmd+K", "space" is "Space". */
function keyWords(key: string): string {
  return key.split("+").map(capital).join("+");
}

/** durationName is a duration token's own name: "motion.duration-breath" and "duration-breath" are both "breath". */
const durationName = (token: string): string => spaced(token.replace(/^(?:(?:motion|duration)[-.](?=.))+/, "").replace(/(?<=.)[-.]duration$/, ""));

/** delayWords is a delay in words: "500ms" is "500 ms", "2s" is "2 seconds", a duration token is its name, with its length when durations has it. */
function delayWords(delay: string, durations?: Readonly<Record<string, number>>): string {
  const m = /^([0-9]+(?:\.[0-9]+)?)(ms|s)$/.exec(delay);
  if (!m) {
    const ms = durations?.[delay];
    const length = ms === undefined ? "" : ` (${ms < 1000 ? `${ms} ms` : `${ms / 1000} s`})`;
    return `the ${durationName(delay)} duration${length}`;
  }
  if (m[2] === "ms") return `${m[1]} ms`;
  return `${m[1]} ${m[1] === "1" ? "second" : "seconds"}`;
}

/** triggerWords is trigger in words: "Tap", "Press Escape", "After 4 seconds", "After the breath duration". */
export function triggerWords(trigger: string, durations?: Readonly<Record<string, number>>): string {
  if (trigger.startsWith("key:")) return `Press ${keyWords(trigger.slice(4))}`;
  if (trigger.startsWith("after:")) return `After ${delayWords(trigger.slice(6), durations)}`;
  return TRIGGERS[trigger] ?? capital(spaced(trigger));
}

/** actionWords is what an interaction's action does, in words. */
export function actionWords(action: string): string {
  return ACTIONS[action] ?? capital(spaced(action));
}
