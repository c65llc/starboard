// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package figmaclient

import (
	"context"
	"net/url"
	"strings"
)

// Bounds is the size of a selected Figma frame in design coordinates.
type Bounds struct{ Width, Height float64 }

// FrameBounds reads a deduplicated batch of frame dimensions from a single file,
// pinned to version. Every address is validated before the first request. It
// returns typed parser or RequestError failures for invalid input, transport
// problems, missing nodes or invalid geometry. No image render or write occurs.
func (c *Client) FrameBounds(ctx context.Context, addresses []string, version string) (map[string]Bounds, error) {
	const operation = "frame geometry"
	batch, err := c.prepareBatch(addresses, version, operation)
	if err != nil {
		return nil, err
	}
	var payload struct {
		Nodes map[string]*struct {
			Document struct {
				ID  string `json:"id"`
				Box Bounds `json:"absoluteBoundingBox"`
			} `json:"document"`
		} `json:"nodes"`
	}
	if err := c.readJSON(ctx, "/v1/files/"+batch.fileKey+"/nodes", url.Values{"ids": {strings.Join(batch.ids, ",")}, "version": {version}, "depth": {"1"}}, operation, &payload); err != nil {
		return nil, err
	}
	bounds := make(map[string]Bounds, len(batch.ids))
	for _, id := range batch.ids {
		node := payload.Nodes[id]
		if node == nil || node.Document.ID != id {
			return nil, c.operationFailure(operation, "A selected frame is missing at the recorded version. Check each comp frame URL and refresh metadata before retrying", nil)
		}
		box := node.Document.Box
		if box.Width <= 0 || box.Height <= 0 {
			return nil, c.operationFailure(operation, "A selected frame has no positive geometry. Give the Figma frame a width and height and retry", nil)
		}
		bounds[id] = box
	}
	return bounds, nil
}
