// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

interface Props {
  value: string;
  change(text: string): void;
}

export function FlowDescription({ value, change }: Props) {
  return (
    <section class="flow-description" aria-labelledby="flow-description-title">
      <div class="flow-section__head">
        <h2 id="flow-description-title">Description</h2>
      </div>
      <textarea aria-labelledby="flow-description-title" rows={4} value={value} onInput={(e) => change(e.currentTarget.value)} />
    </section>
  );
}
