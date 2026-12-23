// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package sketch

import (
	"strconv"
	"strings"
	"unicode/utf16"
	"unicode/utf8"
)

func context() object { return class("graphicsContextSettings", object{"blendMode": 0, "opacity": 1}) }

func gradient() object {
	return class("gradient", object{"gradientType": 0, "elipseLength": 0, "from": "{0, 0}", "to": "{1, 1}", "stops": []object{
		class("gradientStop", object{"position": 0, "color": (Color{Alpha: 1}).record()}),
		class("gradientStop", object{"position": 1, "color": (Color{Red: 1, Green: 1, Blue: 1, Alpha: 1}).record()}),
	}})
}

func style(id string) object {
	return class("style", object{
		"do_objectID": id, "borderOptions": class("borderOptions", object{"isEnabled": false, "dashPattern": []any{}, "lineCapStyle": 0, "lineJoinStyle": 0}),
		"startMarkerType": 0, "endMarkerType": 0, "miterLimit": 10, "windingRule": 1, "innerShadows": []any{},
		"colorControls": class("colorControls", object{"isEnabled": false, "brightness": 0, "contrast": 1, "hue": 0, "saturation": 1}),
	})
}

func point(value string, radius float64) object {
	return class("curvePoint", object{"cornerRadius": radius, "cornerStyle": 0, "curveFrom": value, "curveTo": value, "hasCurveFrom": false, "hasCurveTo": false, "curveMode": 1, "point": value})
}

func (b *builder) layer(id string, layer Layer, depth int) (object, error) {
	if strings.TrimSpace(layer.Name) == "" || !utf8.ValidString(layer.Name) || !layer.Bounds.valid() || !finite(layer.Radius) || layer.Radius < 0 {
		return nil, invalid("Sketch layer needs a readable name and finite nonnegative geometry")
	}
	var properties object
	switch layer.Kind {
	case Group:
		if layer.Text != nil || layer.Fill != nil || layer.Stroke != nil || layer.Radius != 0 {
			return nil, invalid("Sketch group paint must be represented by its own child layers")
		}
		children, err := b.layers(id, layer.Children, depth+1)
		if err != nil {
			return nil, err
		}
		properties = object{"hasClickThrough": true, "groupLayout": class("MSImmutableFreeformGroupLayout", object{}), "layers": children}
	case Rectangle:
		if layer.Text != nil || len(layer.Children) > 0 {
			return nil, invalid("Sketch rectangle cannot contain text or child layers")
		}
		properties = object{
			"edited": false, "fixedRadius": layer.Radius, "hasConvertedToNewRoundCorners": true, "isClosed": true,
			"needsConvertionToNewRoundCorners": false, "pointRadiusBehaviour": 1,
			"points": []object{point("{0, 0}", layer.Radius), point("{1, 0}", layer.Radius), point("{1, 1}", layer.Radius), point("{0, 1}", layer.Radius)},
		}
		paint, err := b.rectanglePaint(id, layer)
		if err != nil {
			return nil, err
		}
		properties["style"] = paint
	case Text:
		if layer.Text == nil || len(layer.Children) > 0 || layer.Fill != nil || layer.Stroke != nil || layer.Radius != 0 {
			return nil, invalid("Sketch text layer requires text content and cannot contain paint or child layers")
		}
		var err error
		properties, err = b.textProperties(id, layer.Bounds, *layer.Text)
		if err != nil {
			return nil, err
		}
	default:
		return nil, invalid("Sketch layer kind is outside the portable subset")
	}
	record := layerRecord(string(layer.Kind), id, layer.Name, layer.Bounds, layer.Hidden, properties)
	if err := addMetadata(record, layer.Reference, layer.Authored); err != nil {
		return nil, err
	}
	return record, nil
}

func (b *builder) rectanglePaint(id string, layer Layer) (object, error) {
	paint := style(b.id("style", id))
	if layer.Fill != nil {
		if !layer.Fill.valid() {
			return nil, invalid("Sketch rectangle fill has an invalid sRGB component")
		}
		paint["fills"] = []object{class("fill", object{
			"isEnabled": true, "color": layer.Fill.record(), "fillType": 0, "noiseIndex": 0, "noiseIntensity": 0,
			"patternFillType": 1, "patternTileScale": 1, "contextSettings": context(), "gradient": gradient(),
		})}
	}
	if layer.Stroke != nil {
		stroke := layer.Stroke
		if !stroke.Color.valid() || !finite(stroke.Width) || stroke.Width <= 0 {
			return nil, invalid("Sketch rectangle stroke needs valid paint and positive finite width")
		}
		paint["borders"] = []object{class("border", object{
			"isEnabled": true, "color": stroke.Color.record(), "fillType": 0, "position": 1, "thickness": stroke.Width,
			"contextSettings": context(), "gradient": gradient(),
		})}
		if stroke.Dashed {
			paint["borderOptions"] = class("borderOptions", object{"isEnabled": true, "dashPattern": []int{3, 3}, "lineCapStyle": 0, "lineJoinStyle": 0})
		}
	}
	return paint, nil
}

func (b *builder) textProperties(id string, bounds Rect, text TextContent) (object, error) {
	if !utf8.ValidString(text.Value) || strings.TrimSpace(text.Font) == "" || !utf8.ValidString(text.Font) || !finite(text.Size) || text.Size <= 0 || !text.Color.valid() {
		return nil, invalid("Sketch text needs valid text, font, positive size and sRGB paint")
	}
	alignment := 0
	if text.Centered {
		alignment = 2
	}
	attributes := object{
		"MSAttributedStringFontAttribute":  class("fontDescriptor", object{"attributes": object{"name": text.Font, "size": text.Size}}),
		"MSAttributedStringColorAttribute": text.Color.record(), "paragraphStyle": class("paragraphStyle", object{"alignment": alignment}),
	}
	paint := style(b.id("style", id))
	paint["textStyle"] = class("textStyle", object{"verticalAlignment": 0, "encodedAttributes": attributes})
	width := strconv.FormatFloat(bounds.Width, 'f', -1, 64)
	height := strconv.FormatFloat(bounds.Height, 'f', -1, 64)
	return object{
		"attributedString": class("attributedString", object{"string": text.Value, "attributes": []object{
			class("stringAttribute", object{"location": 0, "length": len(utf16.Encode([]rune(text.Value))), "attributes": attributes}),
		}}),
		"style": paint, "automaticallyDrawOnUnderlyingPath": false, "dontSynchroniseWithSymbol": false,
		"lineSpacingBehaviour": 2, "textBehaviour": 2, "glyphBounds": "{{0, 0}, {" + width + ", " + height + "}}",
	}, nil
}
