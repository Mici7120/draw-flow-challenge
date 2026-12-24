import ast
import json
import math
import os
import re
import resource
import sys

ALLOWED_AST_NODES = (
    ast.Module,
    ast.Assign,
    ast.Name,
    ast.Store,
    ast.Load,
    ast.Constant,
    ast.BinOp,
    ast.UnaryOp,
    ast.Add,
    ast.Sub,
    ast.Mult,
    ast.Div,
    ast.USub,
    ast.UAdd,
    ast.Compare,
    ast.Eq,
    ast.NotEq,
    ast.Lt,
    ast.LtE,
    ast.Gt,
    ast.GtE,
    ast.If,
    ast.For,
    ast.Pass,
    ast.Expr,
    ast.Call,
)

BLOCKED_NAMES = {
    "os", "subprocess", "socket", "sys", "open", "eval", "exec", "compile",
    "input", "breakpoint", "getattr", "setattr", "delattr", "globals",
    "locals", "vars", "dir", "type", "object", "exit", "quit", "builtins",
    "__builtins__", "__import__", "__loader__", "__spec__", "__name__",
}

SAFE_BUILTINS_NAMES = {"print", "range", "str", "http_get", "http_post"}

MAX_STRING_LITERAL_BYTES = 16 * 1024
MAX_STRING_VALUE_BYTES = 64 * 1024

IDENT_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


class _HTTPError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


def apply_limits(mem_mb):
    """Apply zero-file-write and memory caps fail-closed before reading or parsing untrusted input."""
    resource.setrlimit(resource.RLIMIT_FSIZE, (0, 0))
    mem_bytes = mem_mb * 1024 * 1024
    applied_any_mem = False
    for limit_kind in (resource.RLIMIT_AS, resource.RLIMIT_DATA):
        try:
            soft, hard = resource.getrlimit(limit_kind)
            target = mem_bytes
            if hard != resource.RLIM_INFINITY and target > hard:
                target = hard
            resource.setrlimit(limit_kind, (target, target))
            applied_any_mem = True
        except (ValueError, OSError):
            continue
    return applied_any_mem


def check_ast(source):
    try:
        tree = ast.parse(source, mode="exec")
    except SyntaxError:
        return False

    allowed_calls = set()
    call_funcs = set()

    for node in ast.walk(tree):
        if not isinstance(node, ALLOWED_AST_NODES):
            return False
        if isinstance(node, ast.Expr):
            if (
                not isinstance(node.value, ast.Call)
                or not isinstance(node.value.func, ast.Name)
                or node.value.func.id != "print"
                or len(node.value.args) != 1
                or node.value.keywords
            ):
                return False
            allowed_calls.add(id(node.value))
            call_funcs.add(id(node.value.func))
        elif isinstance(node, ast.For):
            if not isinstance(node.target, ast.Name) or node.orelse:
                return False
            if (
                not isinstance(node.iter, ast.Call)
                or not isinstance(node.iter.func, ast.Name)
                or node.iter.func.id != "range"
                or len(node.iter.args) != 2
                or node.iter.keywords
            ):
                return False
            allowed_calls.add(id(node.iter))
            call_funcs.add(id(node.iter.func))
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and not node.keywords:
                if node.func.id == "str" and len(node.args) == 1:
                    allowed_calls.add(id(node))
                    call_funcs.add(id(node.func))
                elif node.func.id == "http_get" and len(node.args) == 1:
                    allowed_calls.add(id(node))
                    call_funcs.add(id(node.func))
                elif node.func.id == "http_post" and len(node.args) == 2:
                    allowed_calls.add(id(node))
                    call_funcs.add(id(node.func))
        elif isinstance(node, ast.Assign):
            if len(node.targets) != 1 or not isinstance(node.targets[0], ast.Name):
                return False
        elif isinstance(node, ast.Compare):
            if len(node.ops) != 1 or len(node.comparators) != 1:
                return False
        elif isinstance(node, ast.BinOp) and isinstance(node.op, ast.Mult):
            if (
                (isinstance(node.left, ast.Constant) and isinstance(node.left.value, str))
                or (isinstance(node.right, ast.Constant) and isinstance(node.right.value, str))
            ):
                return False
        elif isinstance(node, ast.Constant):
            if isinstance(node.value, bool):
                return False
            if isinstance(node.value, str):
                if len(node.value.encode("utf-8")) > MAX_STRING_LITERAL_BYTES:
                    return False
            elif not isinstance(node.value, (int, float)):
                return False

    for node in ast.walk(tree):
        if isinstance(node, ast.Call):
            if id(node) not in allowed_calls:
                return False
        elif isinstance(node, ast.Name):
            if id(node) in call_funcs:
                continue
            if node.id.startswith("__") or node.id in BLOCKED_NAMES or node.id in SAFE_BUILTINS_NAMES:
                return False

    return tree


def _open_optional_pipe(fd, mode):
    try:
        return os.fdopen(fd, mode, encoding="utf-8")
    except OSError:
        return None


def main():
    mem_mb = int(sys.argv[1]) if len(sys.argv) > 1 else 128
    result_pipe = os.fdopen(3, "w", encoding="utf-8")
    http_req_pipe = _open_optional_pipe(4, "w")
    http_res_pipe = _open_optional_pipe(5, "r")

    def close_http_pipes():
        if http_req_pipe is not None:
            try:
                http_req_pipe.close()
            except OSError:
                pass
        if http_res_pipe is not None:
            try:
                http_res_pipe.close()
            except OSError:
                pass

    def emit(payload):
        close_http_pipes()
        result_pipe.write(json.dumps(payload))
        result_pipe.flush()

    # Apply resource limits BEFORE reading stdin, parsing AST, or compiling untrusted input.
    if not apply_limits(mem_mb):
        emit({
            "status": "resource_limit",
            "variables": {},
            "error": {
                "code": "sandbox_limit_unavailable",
                "message": "sandbox could not enforce required memory limits",
            },
        })
        return

    try:
        source = sys.stdin.read()
        tree = check_ast(source)
    except MemoryError:
        emit({
            "status": "resource_limit",
            "variables": {},
            "error": {"code": "resource_limit_exceeded", "message": "program exceeded the memory limit"},
        })
        return

    if tree is False:
        emit({
            "status": "policy_violation",
            "variables": {},
            "error": {
                "code": "sandbox_policy_violation",
                "message": "disallowed Python construct rejected by sandbox policy",
            },
        })
        return

    try:
        compiled = compile(tree, "<program>", "exec")
    except MemoryError:
        emit({
            "status": "resource_limit",
            "variables": {},
            "error": {"code": "resource_limit_exceeded", "message": "program exceeded the memory limit"},
        })
        return

    _real_print = print
    _real_range = range
    _real_str = str

    def _safe_print(arg):
        _real_print(arg, flush=True)

    def _safe_range(start, stop):
        if isinstance(start, bool) or not isinstance(start, int):
            raise TypeError("for loop bounds must evaluate to integers")
        if isinstance(stop, bool) or not isinstance(stop, int):
            raise TypeError("for loop bounds must evaluate to integers")
        return _real_range(start, stop)

    def _safe_str(arg):
        if isinstance(arg, bool) or not isinstance(arg, (int, float, str)):
            raise TypeError("only numbers and strings can be converted to text")
        if isinstance(arg, float) and not math.isfinite(arg):
            raise ValueError("non-finite number")
        out = _real_str(arg)
        if len(out.encode("utf-8")) > MAX_STRING_VALUE_BYTES:
            raise MemoryError("string exceeded maximum allowed size")
        return out

    def _http_call(method, url_val, body_val=""):
        if not isinstance(url_val, str) or not isinstance(body_val, str):
            raise TypeError("HTTP URL and body must be strings")
        if http_req_pipe is None or http_res_pipe is None:
            raise _HTTPError("http_disabled", "HTTP requests are disabled on this server")
        payload = json.dumps({"method": method, "url": url_val, "body": body_val}) + "\n"
        try:
            http_req_pipe.write(payload)
            http_req_pipe.flush()
            line = http_res_pipe.readline()
        except OSError:
            raise _HTTPError("http_request_failed", "HTTP request bridge closed")
        if not line:
            raise _HTTPError("http_request_failed", "HTTP request bridge closed")
        try:
            resp = json.loads(line)
        except ValueError:
            raise _HTTPError("http_request_failed", "invalid HTTP bridge response")
        if not resp.get("ok"):
            raise _HTTPError(
                resp.get("code") or "http_request_failed",
                resp.get("message") or "HTTP request failed",
            )
        body = resp.get("body", "")
        if not isinstance(body, str) or len(body.encode("utf-8")) > MAX_STRING_VALUE_BYTES:
            raise _HTTPError("http_limit_exceeded", "HTTP response exceeded maximum allowed size")
        return body

    def _safe_http_get(url_val):
        return _http_call("GET", url_val)

    def _safe_http_post(url_val, body_val):
        return _http_call("POST", url_val, body_val)

    safe_globals = {
        "__builtins__": {
            "print": _safe_print,
            "range": _safe_range,
            "str": _safe_str,
            "http_get": _safe_http_get,
            "http_post": _safe_http_post,
        }
    }

    try:
        exec(compiled, safe_globals, safe_globals)
    except _HTTPError as exc:
        emit({
            "status": "runtime_error",
            "variables": {},
            "error": {"code": exc.code, "message": exc.message},
        })
        return
    except ZeroDivisionError:
        emit({
            "status": "runtime_error",
            "variables": {},
            "error": {"code": "division_by_zero", "message": "division by zero"},
        })
        return
    except NameError as exc:
        var_name = getattr(exc, "name", "")
        if isinstance(var_name, str) and IDENT_RE.match(var_name):
            msg = f"variable '{var_name}' is used before assignment"
        else:
            msg = "variable is used before assignment"
        emit({
            "status": "runtime_error",
            "variables": {},
            "error": {"code": "undefined_variable", "message": msg},
        })
        return
    except TypeError as exc:
        msg = _real_str(exc)
        if "for loop bounds" in msg:
            code = "non_integer_bound"
            safe_msg = "for loop bounds must evaluate to integers"
        elif "HTTP URL" in msg:
            code = "type_error"
            safe_msg = "HTTP URL and body must be strings"
        elif "only numbers and strings" in msg:
            code = "type_error"
            safe_msg = "only numbers and strings can be converted to text"
        else:
            code = "type_error"
            safe_msg = "incompatible value types in operation"
        emit({
            "status": "runtime_error",
            "variables": {},
            "error": {"code": code, "message": safe_msg},
        })
        return
    except MemoryError:
        emit({
            "status": "resource_limit",
            "variables": {},
            "error": {"code": "resource_limit_exceeded", "message": "program exceeded the memory limit"},
        })
        return
    except (OverflowError, ValueError):
        emit({
            "status": "resource_limit",
            "variables": {},
            "error": {"code": "resource_limit_exceeded", "message": "numeric value exceeded representable limits"},
        })
        return
    except Exception:
        emit({
            "status": "runtime_error",
            "variables": {},
            "error": {"code": "runtime_error", "message": "program encountered a runtime error"},
        })
        return

    variables = {}
    for k, v in safe_globals.items():
        if k == "__builtins__":
            continue
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            try:
                fv = float(v)
            except OverflowError:
                emit({
                    "status": "resource_limit",
                    "variables": {},
                    "error": {"code": "resource_limit_exceeded", "message": "numeric value exceeded representable limits"},
                })
                return
            if not math.isfinite(fv):
                emit({
                    "status": "runtime_error",
                    "variables": {},
                    "error": {"code": "non_finite_result", "message": "calculation produced a non-finite number"},
                })
                return
            variables[k] = fv
        elif isinstance(v, str):
            if len(v.encode("utf-8")) > MAX_STRING_VALUE_BYTES:
                emit({
                    "status": "resource_limit",
                    "variables": {},
                    "error": {"code": "resource_limit_exceeded", "message": "string variable exceeded maximum allowed size"},
                })
                return
            variables[k] = v

    emit({"status": "succeeded", "variables": variables})


if __name__ == "__main__":
    main()
