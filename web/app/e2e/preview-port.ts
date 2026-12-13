// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

/**
 * Resolve a preview port before interpolating it into the test-server command.
 * @param value Optional STARBOARD_E2E_PORT value.
 * @returns The selected unprivileged port, or the existing 4173 default.
 * @throws RangeError when the value is not a decimal port in the supported range.
 */
export function previewPort(value: string | undefined): number {
  const port = value === undefined ? 4173 : Number(value);
  if ((value !== undefined && !/^\d+$/.test(value)) || !Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new RangeError("Set STARBOARD_E2E_PORT to a decimal TCP port from 1024 to 65535 and rerun.");
  }
  return port;
}
