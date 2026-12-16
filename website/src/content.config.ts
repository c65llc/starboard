// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The docs collection: Starlight's pages (synced from docs/ and the example
// galleries) and the blog's posts, whose front matter starlight-blog extends.
// `art` names the screenshot a page's header, thumbnail and link card are
// drawn from (@uijig/site-kit/docs-art; scripts/content-art.mjs draws them).

import { defineCollection } from "astro:content";
import { z } from "astro/zod";
import { glob } from "astro/loaders";
import { landingLocation, landingSchema } from "../sagegrouse.config";
import { docsLoader } from "@sagegrouse/docs/loaders";
import { docsSchema } from "@sagegrouse/docs/schema";
import { blogSchema } from "starlight-blog/schema";
import { artSchema } from "@uijig/site-kit/docs-art";

export const collections = {
  site: defineCollection({
    loader: glob({ base: landingLocation, pattern: "*/index.md" }),
    schema: landingSchema,
  }),
  docs: defineCollection({
    loader: docsLoader(),
    schema: docsSchema({ extend: (context) => blogSchema(context).extend({ art: artSchema(z).optional() }) }),
  }),
};
