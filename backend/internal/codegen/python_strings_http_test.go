package codegen

import (
	"testing"

	"github.com/Mici7120/draw-flow-challenge/backend/internal/program"
)

func TestGenerateStringsAndHTTP(t *testing.T) {
	ast := program.ValidatedAST{
		Statements: []program.Stmt{
			program.AssignStmt{
				Name:  "raw",
				Value: program.StringExpr{Value: "Hello \"world\" \\\n\t\r\x07\x7f café"},
			},
			program.AssignStmt{
				Name: "greeting",
				Value: program.ConcatExpr{
					Left:  program.StringExpr{Value: "Score: "},
					Right: program.NumberExpr{Value: 42},
				},
			},
			program.AssignStmt{
				Name: "nested",
				Value: program.MathExpr{
					Operator: "+",
					Left: program.ConcatExpr{
						Left:  program.StringExpr{Value: "a"},
						Right: program.StringExpr{Value: "b"},
					},
					Right: program.StringExpr{Value: "c"},
				},
			},
			program.AssignStmt{
				Name: "r1",
				Value: program.HTTPRequestExpr{
					Method: "GET",
					URL:    program.StringExpr{Value: "https://example.com/hello.txt"},
				},
			},
			program.AssignStmt{
				Name: "r2",
				Value: program.HTTPRequestExpr{
					Method: "POST",
					URL:    program.StringExpr{Value: "https://example.com/echo"},
					Body:   program.VarExpr{Name: "greeting"},
				},
			},
			program.AssignStmt{
				Name: "r3",
				Value: program.HTTPRequestExpr{
					Method: "POST",
					URL:    program.StringExpr{Value: "https://example.com/empty"},
				},
			},
			program.OutputStmt{Value: program.VarExpr{Name: "r1"}},
		},
	}

	got, err := Generate(ast)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	want := `raw = "Hello \"world\" \\\n\t\r\x07\x7f café"
greeting = str("Score: ") + str(42)
nested = (str("a") + str("b")) + "c"
r1 = http_get("https://example.com/hello.txt")
r2 = http_post("https://example.com/echo", greeting)
r3 = http_post("https://example.com/empty", "")
print(r1)`
	if got != want {
		t.Fatalf("codegen mismatch\ngot:\n%s\n\nwant:\n%s", got, want)
	}

	if _, err := Generate(program.ValidatedAST{
		Statements: []program.Stmt{
			program.AssignStmt{
				Name:  "bad",
				Value: program.HTTPRequestExpr{Method: "DELETE", URL: program.StringExpr{Value: "https://example.com"}},
			},
		},
	}); err == nil {
		t.Fatal("expected error for unsupported HTTP method in codegen")
	}
}
