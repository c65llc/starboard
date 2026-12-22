// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package penpot

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"reflect"
	"strings"
	"unicode/utf8"
)

const maxJSONDepth = 256

// decodePenpotJSON preflights the ordinary JSON body before unmarshaling it.
// The project builds its WASM bridge with nojsonv2. The standard v1 decoder
// otherwise silently accepts duplicate names and case-folded struct field
// aliases. Only typed record fields are matched exactly; native object maps
// and unrelated future provider fields retain case-sensitive JSON semantics.
func decodePenpotJSON(data []byte, destination any) error {
	if !utf8.Valid(data) {
		return errors.New("JSON must be valid UTF-8")
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.UseNumber()
	validator := jsonValidator{fields: map[reflect.Type]map[string]reflect.Type{}}
	if err := validator.value(decoder, reflect.TypeOf(destination), 0); err != nil {
		return err
	}
	if _, err := decoder.Token(); err != io.EOF {
		return errors.New("JSON must contain exactly one value")
	}
	return json.Unmarshal(data, destination)
}

type jsonValidator struct {
	fields map[reflect.Type]map[string]reflect.Type
}

func (v *jsonValidator) value(decoder *json.Decoder, expected reflect.Type, depth int) error {
	if depth > maxJSONDepth {
		return errors.New("JSON nesting exceeds the provider limit")
	}
	token, err := decoder.Token()
	if err != nil {
		return err
	}
	expected = concreteJSONType(expected)
	switch token {
	case json.Delim('{'):
		seen := map[string]bool{}
		for decoder.More() {
			keyToken, err := decoder.Token()
			if err != nil {
				return err
			}
			key, ok := keyToken.(string)
			if !ok || seen[key] {
				return errors.New("JSON contains a duplicate or invalid object member")
			}
			seen[key] = true
			child, err := v.memberType(expected, key)
			if err != nil {
				return err
			}
			if err := v.value(decoder, child, depth+1); err != nil {
				return err
			}
		}
		_, err = decoder.Token()
		return err
	case json.Delim('['):
		var element reflect.Type
		if expected != nil && (expected.Kind() == reflect.Slice || expected.Kind() == reflect.Array) {
			element = expected.Elem()
		}
		for decoder.More() {
			if err := v.value(decoder, element, depth+1); err != nil {
				return err
			}
		}
		_, err = decoder.Token()
		return err
	default:
		return nil
	}
}

func concreteJSONType(expected reflect.Type) reflect.Type {
	for expected != nil && expected.Kind() == reflect.Pointer {
		expected = expected.Elem()
	}
	if expected == reflect.TypeFor[json.RawMessage]() {
		return nil
	}
	return expected
}

func (v *jsonValidator) memberType(expected reflect.Type, key string) (reflect.Type, error) {
	if expected == nil {
		return nil, nil
	}
	switch expected.Kind() {
	case reflect.Map:
		return expected.Elem(), nil
	case reflect.Struct:
		fields := v.fields[expected]
		if fields == nil {
			fields = make(map[string]reflect.Type, expected.NumField())
			for field := range expected.Fields() {
				name, _, _ := strings.Cut(field.Tag.Get("json"), ",")
				fields[name] = field.Type
			}
			v.fields[expected] = fields
		}
		if exact, ok := fields[key]; ok {
			return exact, nil
		}
		for name := range fields {
			if strings.EqualFold(name, key) {
				return nil, errors.New("JSON contains a noncanonical typed object member")
			}
		}
	}
	return nil, nil
}
