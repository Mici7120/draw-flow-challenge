package program

import (
	"strings"
	"testing"
)

func strPtr(s string) *string { return &s }

func TestValidateStringsAndHTTP(t *testing.T) {
	t.Run("string literal valid and empty allowed", func(t *testing.T) {
		g := Graph{
			Nodes: []Node{
				{ID: "s", Kind: KindStart},
				{ID: "a", Kind: KindAssign, Data: NodeData{Name: "msg"}},
				{ID: "txt", Kind: KindString, Data: NodeData{Text: strPtr("Hello, 世界\n")}},
				{ID: "empty_assign", Kind: KindAssign, Data: NodeData{Name: "empty"}},
				{ID: "empty_txt", Kind: KindString, Data: NodeData{Text: strPtr("")}},
			},
			Edges: []Edge{
				{ID: "e1", Source: "s", SourcePort: "next", Target: "a", TargetPort: "in"},
				{ID: "e2", Source: "txt", SourcePort: "value", Target: "a", TargetPort: "value"},
				{ID: "e3", Source: "a", SourcePort: "next", Target: "empty_assign", TargetPort: "in"},
				{ID: "e4", Source: "empty_txt", SourcePort: "value", Target: "empty_assign", TargetPort: "value"},
			},
		}
		ast, verr := ValidateForRun(g)
		if verr != nil {
			t.Fatalf("unexpected error: %v", verr)
		}
		if len(ast.Statements) != 2 {
			t.Fatalf("expected 2 statements, got %d", len(ast.Statements))
		}
	})

	t.Run("string missing text, invalid utf8, and too long", func(t *testing.T) {
		cases := []struct {
			name string
			data NodeData
			code string
		}{
			{"nil text", NodeData{}, "missing_input"},
			{"invalid utf8", NodeData{Text: strPtr(string([]byte{0xff, 0xfe}))}, "invalid_string"},
			{"too long", NodeData{Text: strPtr(strings.Repeat("a", MaxStringLiteralBytes+1))}, "string_too_long"},
		}
		for _, tc := range cases {
			t.Run(tc.name, func(t *testing.T) {
				g := Graph{
					Nodes: []Node{
						{ID: "s", Kind: KindStart},
						{ID: "a", Kind: KindAssign, Data: NodeData{Name: "msg"}},
						{ID: "txt", Kind: KindString, Data: tc.data},
					},
					Edges: []Edge{
						{ID: "e1", Source: "s", SourcePort: "next", Target: "a", TargetPort: "in"},
						{ID: "e2", Source: "txt", SourcePort: "value", Target: "a", TargetPort: "value"},
					},
				}
				_, verr := ValidateForRun(g)
				if verr == nil {
					t.Fatalf("expected error %s, got nil", tc.code)
				}
				if verr.Issues[0].Code != tc.code {
					t.Fatalf("expected code %s, got %+v", tc.code, verr.Issues)
				}
			})
		}
	})

	t.Run("concat wired and inline", func(t *testing.T) {
		n := 42.0
		g := Graph{
			Nodes: []Node{
				{ID: "s", Kind: KindStart},
				{ID: "out", Kind: KindOutput},
				{ID: "c", Kind: KindConcat, Data: NodeData{Right: &n}},
				{ID: "lbl", Kind: KindString, Data: NodeData{Text: strPtr("Score: ")}},
			},
			Edges: []Edge{
				{ID: "e1", Source: "s", SourcePort: "next", Target: "out", TargetPort: "in"},
				{ID: "e2", Source: "lbl", SourcePort: "value", Target: "c", TargetPort: "left"},
				{ID: "e3", Source: "c", SourcePort: "value", Target: "out", TargetPort: "value"},
			},
		}
		ast, verr := ValidateForRun(g)
		if verr != nil {
			t.Fatalf("unexpected error: %v", verr)
		}
		outStmt, ok := ast.Statements[0].(OutputStmt)
		if !ok {
			t.Fatalf("expected OutputStmt, got %T", ast.Statements[0])
		}
		if _, ok := outStmt.Value.(ConcatExpr); !ok {
			t.Fatalf("expected ConcatExpr, got %T", outStmt.Value)
		}
	})

	t.Run("reserved names str, http_get, http_post rejected", func(t *testing.T) {
		for _, name := range []string{"str", "http_get", "http_post"} {
			n := 1.0
			g := Graph{
				Nodes: []Node{
					{ID: "s", Kind: KindStart},
					{ID: "a", Kind: KindAssign, Data: NodeData{Name: name, Value: &n}},
				},
				Edges: []Edge{
					{ID: "e1", Source: "s", SourcePort: "next", Target: "a", TargetPort: "in"},
				},
			}
			_, verr := ValidateForRun(g)
			if verr == nil || verr.Issues[0].Code != "invalid_identifier" {
				t.Fatalf("expected invalid_identifier for %q, got %v", name, verr)
			}
		}
	})

	t.Run("http_request GET and POST validation", func(t *testing.T) {
		gGet := Graph{
			Nodes: []Node{
				{ID: "s", Kind: KindStart},
				{ID: "a", Kind: KindAssign, Data: NodeData{Name: "resp"}},
				{ID: "h", Kind: KindHTTPRequest, Data: NodeData{Method: "get", URL: strPtr("https://example.com/a")}},
			},
			Edges: []Edge{
				{ID: "e1", Source: "s", SourcePort: "next", Target: "a", TargetPort: "in"},
				{ID: "e2", Source: "h", SourcePort: "value", Target: "a", TargetPort: "value"},
			},
		}
		ast, verr := ValidateForRun(gGet)
		if verr != nil {
			t.Fatalf("unexpected error: %v", verr)
		}
		he := ast.Statements[0].(AssignStmt).Value.(HTTPRequestExpr)
		if he.Method != "GET" || he.Body != nil {
			t.Fatalf("unexpected HTTPRequestExpr: %+v", he)
		}

		gPost := Graph{
			Nodes: []Node{
				{ID: "s", Kind: KindStart},
				{ID: "a", Kind: KindAssign, Data: NodeData{Name: "resp"}},
				{ID: "h", Kind: KindHTTPRequest, Data: NodeData{Method: "POST", URL: strPtr("https://example.com/p"), Body: strPtr("hi")}},
			},
			Edges: []Edge{
				{ID: "e1", Source: "s", SourcePort: "next", Target: "a", TargetPort: "in"},
				{ID: "e2", Source: "h", SourcePort: "value", Target: "a", TargetPort: "value"},
			},
		}
		if _, verr := ValidateForRun(gPost); verr != nil {
			t.Fatalf("unexpected POST error: %v", verr)
		}
	})

	t.Run("http_request rejects bad method, blank url, and GET body edge", func(t *testing.T) {
		gBadMethod := Graph{
			Nodes: []Node{
				{ID: "s", Kind: KindStart},
				{ID: "a", Kind: KindAssign, Data: NodeData{Name: "resp"}},
				{ID: "h", Kind: KindHTTPRequest, Data: NodeData{Method: "DELETE", URL: strPtr("https://example.com")}},
			},
			Edges: []Edge{
				{ID: "e1", Source: "s", SourcePort: "next", Target: "a", TargetPort: "in"},
				{ID: "e2", Source: "h", SourcePort: "value", Target: "a", TargetPort: "value"},
			},
		}
		if _, verr := ValidateForRun(gBadMethod); verr == nil {
			t.Fatal("expected error for DELETE method")
		}

		gBlankURL := Graph{
			Nodes: []Node{
				{ID: "s", Kind: KindStart},
				{ID: "a", Kind: KindAssign, Data: NodeData{Name: "resp"}},
				{ID: "h", Kind: KindHTTPRequest, Data: NodeData{Method: "GET", URL: strPtr("   ")}},
			},
			Edges: []Edge{
				{ID: "e1", Source: "s", SourcePort: "next", Target: "a", TargetPort: "in"},
				{ID: "e2", Source: "h", SourcePort: "value", Target: "a", TargetPort: "value"},
			},
		}
		if _, verr := ValidateForRun(gBlankURL); verr == nil {
			t.Fatal("expected error for blank URL")
		}

		gGetBody := Graph{
			Nodes: []Node{
				{ID: "s", Kind: KindStart},
				{ID: "a", Kind: KindAssign, Data: NodeData{Name: "resp"}},
				{ID: "h", Kind: KindHTTPRequest, Data: NodeData{Method: "GET", URL: strPtr("https://example.com")}},
				{ID: "b", Kind: KindString, Data: NodeData{Text: strPtr("nope")}},
			},
			Edges: []Edge{
				{ID: "e1", Source: "s", SourcePort: "next", Target: "a", TargetPort: "in"},
				{ID: "e2", Source: "h", SourcePort: "value", Target: "a", TargetPort: "value"},
				{ID: "e3", Source: "b", SourcePort: "value", Target: "h", TargetPort: "body"},
			},
		}
		if _, verr := ValidateForRun(gGetBody); verr == nil {
			t.Fatal("expected error for GET body connection")
		}
	})

	t.Run("for loop rejects string literal bound", func(t *testing.T) {
		n := 5.0
		g := Graph{
			Nodes: []Node{
				{ID: "s", Kind: KindStart},
				{ID: "f", Kind: KindFor, Data: NodeData{Name: "i", To: &n}},
				{ID: "txt", Kind: KindString, Data: NodeData{Text: strPtr("1")}},
			},
			Edges: []Edge{
				{ID: "e1", Source: "s", SourcePort: "next", Target: "f", TargetPort: "in"},
				{ID: "e2", Source: "txt", SourcePort: "value", Target: "f", TargetPort: "from"},
			},
		}
		_, verr := ValidateForRun(g)
		if verr == nil || verr.Issues[0].Code != "non_integer_bound" {
			t.Fatalf("expected non_integer_bound, got %v", verr)
		}
	})
}
