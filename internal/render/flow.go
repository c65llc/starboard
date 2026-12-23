// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package render

import (
	"slices"
	"strconv"
)

// FlowCard is one place of a flow's picture. The first card is the start.
type FlowCard struct {
	// Title is the place in words, and Ref the reference to its screen, or
	// "" for a moment, which is drawn dashed.
	Title, Ref string
	Exits      []FlowExit
}

// FlowExit is one way out of a card: what the person uses, and the index of
// the card it leads to.
type FlowExit struct {
	Label string
	To    int
}

// The measures of a flow's picture.
const (
	flowCardW  = 208
	flowHeadH  = 48
	flowExitH  = 24
	flowRowGap = 28 // between two cards of a column
	flowLane   = 10 // between two lines side by side
	flowPad    = 12
	flowDotR   = 3.5
	flowInset  = 20 // from a line to the nearest card
	flowArrow  = 7
)

// flowLine is a line of the picture, as the turns it takes.
type flowLine struct {
	from, exit, to int
	isDirect       bool // to the next column, so it needs no lane under the cards
}

// Flow draws a flow from its start, at the left, in columns: a card is one
// column after the first card that leads to it. A line to the next column
// goes straight there; any other goes under the cards, each in a lane of its
// own, so no line crosses a card.
func Flow(title string, cards []FlowCard) []byte {
	col, order := flowColumns(cards)
	count := slices.Max(append([]int{0}, col...)) + 1

	height := func(c FlowCard) float64 { return flowHeadH + flowExitH*float64(len(c.Exits)) }
	y := make([]float64, len(cards))
	below := slices.Repeat([]float64{margin}, count) // where the next card of a column goes
	for _, i := range order {
		y[i] = below[col[i]]
		below[col[i]] += height(cards[i]) + flowRowGap
	}
	bottom := slices.Max(below) - flowRowGap

	// A gap is the space left of a column (gap 0 is left of the first one,
	// gap count right of the last), as wide as the lines that turn in it need.
	var lines []flowLine
	turns := make([]int, count+1)
	lanes := 0
	for i, c := range cards {
		for j, e := range c.Exits {
			l := flowLine{from: i, exit: j, to: e.To, isDirect: col[e.To] == col[i]+1}
			lines = append(lines, l)
			turns[col[i]+1]++
			if !l.isDirect {
				turns[col[e.To]]++
				lanes++
			}
		}
	}
	x := make([]float64, count)
	gap := make([]float64, count+1) // where each gap's first line turns
	at := 0.0
	for g := range gap {
		gap[g] = at + flowInset
		width := 2*flowInset + flowLane*float64(max(turns[g]-1, 0))
		if turns[g] == 0 {
			width = margin
		}
		at += width
		if g < count {
			x[g] = at
			at += flowCardW
		}
	}
	h := bottom + margin
	if lanes > 0 {
		h = bottom + flowInset + flowLane*float64(lanes-1) + margin
	}

	r := &renderer{st: neutral}
	r.open("svg", "xmlns", "http://www.w3.org/2000/svg", "width", num(at), "height", num(h), "viewBox", "0 0 "+num(at)+" "+num(h), "role", "img", "aria-label", title)
	r.b.WriteString(">\n<title>")
	r.esc(title)
	r.b.WriteString("</title>\n")
	r.el("rect", "width", num(at), "height", num(h), "fill", r.st.Surface)

	turned := make([]int, len(turns))
	turn := func(g int) float64 {
		turned[g]++
		return gap[g] + flowLane*float64(turned[g]-1)
	}
	lane := 0
	for _, l := range lines {
		from, to := col[l.from], col[l.to]
		startX, startY := x[from]+flowCardW, y[l.from]+flowHeadH+flowExitH*(float64(l.exit)+0.5)
		endX, endY := x[to], y[l.to]+flowHeadH/2
		d := "M" + num(startX) + " " + num(startY) + "H" + num(turn(from+1))
		if !l.isDirect {
			d += "V" + num(bottom+flowInset+flowLane*float64(lane)) + "H" + num(turn(to))
			lane++
		}
		r.el("path", "class", "move", "d", d+"V"+num(endY)+"H"+num(endX-flowArrow), "fill", "none", "stroke", r.st.NameFill, "stroke-width", "1.25", "stroke-linejoin", "round")
		r.el("path", "class", "arrow", "d", "M"+num(endX)+" "+num(endY)+"l-"+strconv.Itoa(flowArrow)+" -4v8z", "fill", r.st.NameFill)
	}
	for i, c := range cards {
		r.flowCard(c, i == 0, x[col[i]], y[i], height(c))
	}
	r.b.WriteString("</svg>\n")
	return []byte(r.b.String())
}

// flowCard draws one card with its exits, a row and a dot each.
func (r *renderer) flowCard(c FlowCard, isStart bool, x, y, h float64) {
	attrs := []string{"class", "place", "x", num(x), "y", num(y), "width", num(flowCardW), "height", num(h), "rx", "8", "fill", r.st.Surface, "stroke", r.st.Stroke, "stroke-width", "1.5"}
	if c.Ref == "" {
		attrs = append(attrs, "stroke-dasharray", dashPattern)
	}
	r.el("rect", attrs...)
	room := float64(flowCardW - 2*flowPad)
	titleY := y + 20
	if c.Ref == "" {
		titleY = y + 28
	}
	if isStart {
		const start = "Start"
		r.text(start, "class", "start", "x", num(x+flowCardW-flowPad), "y", num(titleY), "text-anchor", "end", "font-size", fnum(r.st.NameSize+1), "font-family", r.st.LabelFont, "fill", r.st.NameFill)
		room -= textWidth(start, r.st.NameSize+1) + flowPad
	}
	size := r.st.LabelSize + 1
	r.text(truncate(c.Title, room, size), "class", "title", "x", num(x+flowPad), "y", num(titleY), "font-size", fnum(size), "font-weight", "600", "font-family", r.st.LabelFont, "fill", r.st.LabelFill)
	if c.Ref != "" {
		r.text(truncate(c.Ref, flowCardW-2*flowPad, r.st.NameSize+1), "class", "ref", "x", num(x+flowPad), "y", num(y+36), "font-size", fnum(r.st.NameSize+1), "font-family", r.st.NameFont, "fill", r.st.NameFill)
	}
	for j, e := range c.Exits {
		top := y + flowHeadH + flowExitH*float64(j)
		r.el("path", "d", "M"+num(x)+" "+num(top)+"h"+num(flowCardW), "stroke", r.st.Stroke, "stroke-width", "0.5")
		r.text(truncate(e.Label, flowCardW-2*flowPad, r.st.LabelSize), "class", "exit", "x", num(x+flowPad), "y", num(top+16), "font-size", fnum(r.st.LabelSize), "font-family", r.st.LabelFont, "fill", r.st.LabelFill)
		r.el("circle", "cx", num(x+flowCardW), "cy", num(top+flowExitH/2), "r", fnum(flowDotR), "fill", r.st.Surface, "stroke", r.st.NameFill, "stroke-width", "1.25")
	}
}

// flowColumns is the column of each card: the start's is 0, and any other's
// is one after the first card found to lead to it. What nothing leads to
// starts again from the left. order is the cards as they were found, which
// is the order a column stacks them in: that of the exits leading to them.
func flowColumns(cards []FlowCard) (col, order []int) {
	col = slices.Repeat([]int{-1}, len(cards))
	for start := range cards {
		if col[start] >= 0 {
			continue
		}
		col[start] = 0
		for queue := []int{start}; len(queue) > 0; queue = queue[1:] {
			order = append(order, queue[0])
			for _, e := range cards[queue[0]].Exits {
				if col[e.To] < 0 {
					col[e.To] = col[queue[0]] + 1
					queue = append(queue, e.To)
				}
			}
		}
	}
	return col, order
}
