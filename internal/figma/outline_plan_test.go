// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package figma

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"

	"github.com/c65llc/starboard/internal/registry"
)

func planJSON(t *testing.T, root string) (string, OutlinePlan) {
	t.Helper()
	plan, err := PlanOutline([]byte(`{"format":"uijig.starboard.outline","version":1,"root":` + root + `}`))
	if err != nil {
		t.Fatal(err)
	}
	data, err := json.Marshal(plan.Layout)
	if err != nil {
		t.Fatal(err)
	}
	return string(data), plan
}

func TestPlanOutlinePreservesAuthoredFieldsAndRegions(t *testing.T) {
	root := `{"id":"root","name":"Screen","type":"FRAME","reference":"starboard:checkout.main","children":[
		{"id":"new","name":"Cart","type":"TEXT","characters":"Extra"},
		{"id":"row","name":"Renamed in Figma","type":"FRAME","reference":"starboard:checkout.main#cart","authored":{"region":"cart","kind":"row","gap":8,"in":["loading"],"status":"shipped"},"children":[
			{"id":"label","name":"Price","type":"TEXT","reference":"starboard:checkout.main#total","authored":{"region":"total","kind":"text","label":"Price","status":"shipped"}},
			{"id":"widget","name":"Account","type":"INSTANCE","reference":"starboard:checkout.main#account","authored":{"region":"account","widget":"account-summary","set":{"total":{"label":"12.00"}}},"children":[{"id":"expanded","name":"Expanded widget","type":"TEXT","characters":"Do not inline"}]}
		]},
		{"id":"vector","name":"Logo","type":"VECTOR"}
	]}`
	layout, plan := planJSON(t, root)
	expected := `[{"kind":"text","label":"Extra","region":"cart-2","status":"proposed"},{"children":[{"kind":"text","label":"Price","region":"total","status":"shipped"},{"region":"account","set":{"total":{"label":"12.00"}},"widget":"account-summary"}],"gap":8,"in":["loading"],"kind":"row","region":"cart","status":"shipped"}]`
	if layout != expected {
		t.Fatalf("layout = %s, want %s", layout, expected)
	}
	for _, id := range []string{"new", "expanded", "vector"} {
		if !hasOutlineFinding(plan, id) {
			t.Errorf("missing review finding for %s: %+v", id, plan.Findings)
		}
	}
}

func TestPlanOutlineInfersLayoutAndAbsolutePositions(t *testing.T) {
	root := `{"id":"root","name":"Checkout – Card","type":"FRAME","layoutMode":"VERTICAL","itemSpacing":12,"paddingTop":8,"paddingRight":8,"paddingBottom":8,"paddingLeft":8,"primaryAxisAlignItems":"SPACE_BETWEEN","counterAxisAlignItems":"CENTER","children":[
		{"id":"row","name":"Items","type":"FRAME","layoutMode":"HORIZONTAL","layoutWrap":"WRAP","itemSpacing":4,"counterAxisSpacing":9,"children":[
			{"id":"price","name":"1 Price","type":"TEXT","characters":"Price"},
			{"id":"action","name":"Pay Now","type":"FRAME","boundVariables":{"fill":"color/accent"},"children":[{"id":"button-text","name":"Label","type":"TEXT","characters":"Pay"}]}]},
		{"id":"absolute","name":"Map","type":"GROUP","layoutMode":"NONE","bounds":{"x":10,"y":20,"width":200,"height":100},"children":[
			{"id":"pin","name":"Pin","type":"TEXT","characters":"Here","bounds":{"x":15,"y":28,"width":20,"height":11}}]},
		{"id":"hidden","name":"Hidden","type":"TEXT","visible":false}
	]}`
	layout, plan := planJSON(t, root)
	for _, want := range []string{`"region":"checkout-card"`, `"kind":"column"`, `"gap":12`, `"padding":8`, `"align":"center"`, `"justify":"space-between"`, `"kind":"wrap"`, `"region":"region-1-price"`, `"kind":"primary-action"`, `"label":"Pay"`, `"kind":"freeform"`, `"position":{"height":11,"width":20,"x":5,"y":8}`} {
		if !strings.Contains(layout, want) {
			t.Errorf("layout lacks %s: %s", want, layout)
		}
	}
	doc := []byte(`{"screens":{"checkout.main":{"title":"Checkout","area":"checkout","presentation":"root","layout":` + layout + `}}}`)
	if _, diagnostics := registry.Parse(doc); len(diagnostics) != 0 {
		t.Fatalf("inferred layout fails registry validation: %+v", diagnostics)
	}
	if strings.Contains(layout, `"region":"hidden"`) {
		t.Fatalf("hidden layer entered layout: %s", layout)
	}
	for _, id := range []string{"root", "row", "action", "button-text", "absolute", "pin", "hidden", "price"} {
		if !hasOutlineFinding(plan, id) {
			t.Errorf("missing review finding for %s", id)
		}
	}
}

func TestPlanOutlineRejectsConflictingAuthoredIdentity(t *testing.T) {
	for _, second := range []string{
		`"reference":"starboard:checkout.main#total","authored":{"region":"total","kind":"text"}`,
		`"reference":"starboard:checkout.other#other","authored":{"region":"other","kind":"text"}`,
	} {
		raw := `{"format":"uijig.starboard.outline","version":1,"root":{"id":"root","name":"Screen","type":"FRAME","reference":"starboard:checkout.main","children":[{"id":"first","name":"Price","type":"TEXT","reference":"starboard:checkout.main#total","authored":{"region":"total","kind":"text"}},{"id":"other","name":"Other","type":"TEXT",` + second + `}]}}`
		if _, err := PlanOutline([]byte(raw)); err == nil {
			t.Fatalf("accepted conflicting marked region: %s", second)
		}
	}
}

func hasOutlineFinding(plan OutlinePlan, id string) bool {
	for _, finding := range plan.Findings {
		if finding.NodeID == id && finding.Reason != "" {
			return true
		}
	}
	return false
}

func TestPlanOutlineReportsUnrepresentableNativeProperties(t *testing.T) {
	root := `{"id":"root","name":"Note","type":"FRAME","reference":"starboard:notes.home","children":[
 {"id":"grid","name":"","type":"FRAME","layoutMode":"GRID","gridColumnCount":13,"gridColumnGap":3.5,"gridRowGap":8,"paddingTop":5,"paddingLeft":8,"children":[{"id":"odd","name":"-","type":"TEXT","characters":"Text","layoutPositioning":"ABSOLUTE","layoutSizingHorizontal":"HUG"}]},
 {"id":"section","name":"Section","type":"GROUP","layoutMode":"NONE","bounds":{"x":0,"y":0,"width":10,"height":10},"children":[{"id":"bad-bounds","name":"Text","type":"TEXT","characters":"Label","bounds":{"x":-1,"y":0,"width":10,"height":10}}]},
 {"id":"row","name":"Row","type":"FRAME","layoutMode":"HORIZONTAL","itemSpacing":-3,"primaryAxisAlignItems":"SPACE_EVENLY","counterAxisAlignItems":"BASELINE","counterAxisAlignContent":"SPACE_BETWEEN"},
 {"id":"column","name":"Column","type":"FRAME","layoutMode":"VERTICAL","itemSpacing":10001},
 {"id":"hidden","name":"Hidden","type":"GROUP","visible":false,"children":[{"id":"hidden-child","name":"Skipped","type":"TEXT"}]}
 ]}`
	layout, plan := planJSON(t, root)
	for _, want := range []string{`"region":"region"`, `"region":"region-2"`, `"kind":"grid"`, `"gap":4`, `"kind":"section"`, `"kind":"row"`, `"kind":"column"`} {
		if !strings.Contains(layout, want) {
			t.Errorf("layout lacks %s: %s", want, layout)
		}
	}
	for _, unwanted := range []string{`"columns":13`, `"padding":5`, `"gap":-3`, `"gap":10001`, `"region":"hidden"`} {
		if strings.Contains(layout, unwanted) {
			t.Errorf("outside-contract property was projected: %s", unwanted)
		}
	}
	for _, id := range []string{"grid", "odd", "section", "bad-bounds", "row", "column", "hidden", "hidden-child"} {
		if !hasOutlineFinding(plan, id) {
			t.Errorf("missing review for %s", id)
		}
	}
}

func TestPlanOutlinePositionsChildrenOfAnAuthoredFreeform(t *testing.T) {
	root := `{"id":"root","name":"Map","type":"FRAME","reference":"starboard:map.home#map","authored":{"region":"map","kind":"freeform"},"bounds":{"x":1,"y":2,"width":80,"height":50},"children":[
 {"id":"existing","name":"Existing","type":"TEXT","reference":"starboard:map.home#existing","authored":{"region":"existing","kind":"text","position":{"x":1,"y":2}}},
 {"id":"moved","name":"Moved","type":"TEXT","reference":"starboard:map.home#moved","authored":{"region":"moved","kind":"text"},"bounds":{"x":11,"y":12,"width":20,"height":15}},
 {"id":"invalid","name":"Missing geometry","type":"TEXT","characters":"Skip"},
 {"id":"outside","name":"Outside","type":"TEXT","characters":"Skip","bounds":{"x":10002,"y":0,"width":10,"height":10}}]}`
	layout, plan := planJSON(t, root)
	for _, want := range []string{`"position":{"x":1,"y":2}`, `"position":{"height":15,"width":20,"x":10,"y":10}`} {
		if !strings.Contains(layout, want) {
			t.Errorf("missing position %s: %s", want, layout)
		}
	}
	for _, id := range []string{"moved", "invalid", "outside"} {
		if !hasOutlineFinding(plan, id) {
			t.Errorf("missing finding %s", id)
		}
	}
}

func TestPlanOutlineRefusesEmptyOrInvalidInputs(t *testing.T) {
	for _, raw := range []string{
		"not-json",
		`{"format":"uijig.starboard.outline","version":1,"root":{"id":"root","name":"Empty","type":"FRAME","reference":"starboard:empty.home","children":[{"id":"shape","name":"Shape","type":"RECTANGLE"}]}}`,
	} {
		if _, err := PlanOutline([]byte(raw)); err == nil {
			t.Errorf("accepted unusable outline: %s", raw)
		}
	}
}

func TestPlanOutlineMapsSupportedGridAndReportsTextDecorations(t *testing.T) {
	root := `{"id":"grid","name":"Cards","type":"FRAME","layoutMode":"GRID","gridColumnCount":3,"gridColumnGap":5,"gridRowGap":5,"children":[{"id":"title","name":"Title","type":"TEXT","characters":"Travel","children":[{"id":"decoration","name":"Decoration","type":"VECTOR"}]}]}`
	layout, plan := planJSON(t, root)
	if !strings.Contains(layout, `"columns":3`) || !strings.Contains(layout, `"gap":5`) || !hasOutlineFinding(plan, "decoration") {
		t.Fatalf("grid or decoration mapping incomplete: %s, %+v", layout, plan.Findings)
	}
}

func TestPlanOutlineReservesAuthoredListTemplateNamesBeforeInferringSiblings(t *testing.T) {
	root := `{"id":"root","name":"Screen","type":"FRAME","reference":"starboard:checkout.main","children":[
		{"id":"new-price","name":"Price","type":"TEXT","characters":"New price"},
		{"id":"new-entry","name":"Entry","type":"TEXT","characters":"New entry"},
		{"id":"list","name":"Items","type":"FRAME","reference":"starboard:checkout.main#items","authored":{"region":"items","kind":"list","item":{"region":"entry","kind":"row","children":[{"region":"price","kind":"text","label":"Original price"}]}},"children":[{"id":"visual","name":"Static price","type":"TEXT","reference":"starboard:checkout.main#price","authored":{"region":"price","kind":"text"}}]}
	]}`
	layout, plan := planJSON(t, root)
	for _, want := range []string{`"region":"price-2"`, `"region":"entry-2"`, `"region":"price"`, `"region":"entry"`, `"label":"Original price"`} {
		if !strings.Contains(layout, want) {
			t.Fatalf("proposal lacks %s: %s", want, layout)
		}
	}
	if !hasOutlineFinding(plan, "visual") {
		t.Fatalf("static list drawing was not separately reported: %+v", plan.Findings)
	}
	doc := []byte(`{"screens":{"checkout.main":{"title":"Checkout","area":"checkout","presentation":"root","layout":` + layout + `}}}`)
	if _, diagnostics := registry.Parse(doc); len(diagnostics) != 0 {
		t.Fatalf("inferred sibling conflicts with a retained list item: %+v", diagnostics)
	}
}

func TestPlanOutlineKeepsUnnamedAuthoredListItems(t *testing.T) {
	for _, item := range []string{
		`{"kind":"card","label":"Activity"}`,
		`{"kind":"row","children":[{"region":"price","kind":"text"},{"region":"lines","kind":"list","item":{"kind":"text"}}]}`,
		`{"widget":"activity-card"}`,
	} {
		layout, _ := planJSON(t, `{"id":"root","name":"Screen","type":"FRAME","reference":"starboard:checkout.main","children":[
			{"id":"new-price","name":"Price","type":"TEXT","characters":"New price"},
			{"id":"list","name":"Items","type":"FRAME","reference":"starboard:checkout.main#items","authored":{"region":"items","kind":"list","item":`+item+`}}
		]}`)
		var regions []map[string]any
		if err := json.Unmarshal([]byte(layout), &regions); err != nil {
			t.Fatal(err)
		}
		want := map[string]any{}
		if err := json.Unmarshal([]byte(item), &want); err != nil {
			t.Fatal(err)
		}
		if got := regions[1]["item"]; !reflect.DeepEqual(got, want) {
			t.Errorf("item = %v, want %v", got, want)
		}
		// A name inside an unnamed item is still taken.
		isTaken := strings.Contains(item, `"price"`)
		if got := regions[0]["region"]; (got == "price-2") != isTaken {
			t.Errorf("inferred sibling of %s = %v", item, got)
		}
	}
}

func TestPlanOutlineRefusesConflictingOrMalformedRetainedListNames(t *testing.T) {
	for _, item := range []string{
		`{"region":"total","kind":"text"}`,
		`{"region":"entry","kind":"row","children":[{"region":"entry","kind":"text"}]}`,
		`{"region":"entry","kind":"list","item":{"region":"total","kind":"text"}}`,
		`{"kind":"row","children":[{"region":"total","kind":"text"}]}`,
		`{"kind":"row","children":[{"kind":"text"}]}`, `{"region":"No","kind":"text"}`, `{"region":null,"kind":"text"}`,
		`{"region":"entry","kind":"row","children":{}}`, `{"region":"entry"}`, `{}`, `[]`, `null`,
	} {
		raw := `{"format":"uijig.starboard.outline","version":1,"root":{"id":"root","name":"Screen","type":"FRAME","reference":"starboard:checkout.main","children":[{"id":"total","name":"Total","type":"TEXT","reference":"starboard:checkout.main#total","authored":{"region":"total","kind":"text"}},{"id":"list","name":"Items","type":"FRAME","reference":"starboard:checkout.main#items","authored":{"region":"items","kind":"list","item":` + item + `}}]}}`
		if _, err := PlanOutline([]byte(raw)); err == nil {
			t.Errorf("accepted ambiguous or malformed retained template: %s", item)
		}
	}
}
