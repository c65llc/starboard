// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

/** without is a copy of an object with key left out. */
export function without<T extends object, K extends keyof T>(object: T, key: K): Omit<T, K> {
  return Object.fromEntries(Object.entries(object).filter(([k]) => k !== key)) as Omit<T, K>;
}
