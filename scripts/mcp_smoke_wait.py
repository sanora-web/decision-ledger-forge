#!/usr/bin/env python3
"""Background version of mcp_smoke.py. Starts a localhost callback listener, writes the Atlassian
authorization URL to a file, then waits up to 20 minutes for the consent callback. After the callback
it lists the tools and calls two of them, and writes everything to the result file.

Usage: python scripts/mcp_smoke_wait.py <appId-uuid>

Files (in /workspace/contests/codegeist-2026/devpost/):
  mcp-auth-url.txt      the URL the browser must open
  mcp-smoke-status.txt  progress lines
  mcp-smoke-result.txt  tools/list and tool call results
Tokens and the authorization code are never written.
Callback: http://localhost:8765/callback
"""
import asyncio, json, os, sys, threading, time
from datetime import datetime
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse, parse_qs

from mcp import ClientSession
from mcp.client.auth import OAuthClientProvider, TokenStorage
from mcp.client.streamable_http import create_mcp_http_client, streamable_http_client
from mcp.shared.auth import AuthorizationCodeResult, OAuthClientInformationFull, OAuthClientMetadata, OAuthToken

PORT = 8765
REDIRECT = f"http://localhost:{PORT}/callback"
WAIT_SECONDS = 20 * 60
OUT = "/workspace/contests/codegeist-2026/devpost"
URL_FILE = f"{OUT}/mcp-auth-url.txt"
STATUS = f"{OUT}/mcp-smoke-status.txt"
RESULT = f"{OUT}/mcp-smoke-result.txt"

secret_strings = set()


def scrub(text):
    for s in list(secret_strings):
        if s:
            text = text.replace(s, "***")
    return text


def status(msg):
    line = f"{datetime.now().strftime('%Y-%m-%d %H:%M:%S')} KST  {scrub(str(msg))}"
    with open(STATUS, "a") as f:
        f.write(line + "\n")
    print(line, flush=True)


class MemoryStorage(TokenStorage):
    def __init__(self):
        self.tokens = None
        self.client_info = None

    async def get_tokens(self):
        return self.tokens

    async def set_tokens(self, tokens: OAuthToken):
        self.tokens = tokens
        for v in (getattr(tokens, "access_token", None), getattr(tokens, "refresh_token", None)):
            if v:
                secret_strings.add(v)

    async def get_client_info(self):
        return self.client_info

    async def set_client_info(self, info: OAuthClientInformationFull):
        self.client_info = info
        if getattr(info, "client_secret", None):
            secret_strings.add(info.client_secret)


def start_listener():
    box = {}
    done = threading.Event()

    class H(BaseHTTPRequestHandler):
        def do_GET(self):
            path = urlparse(self.path)
            if path.path != "/callback":
                self.send_response(404)
                self.end_headers()
                return
            q = parse_qs(path.query)
            box.update({k: v[0] for k, v in q.items()})
            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            self.wfile.write(b"Authorization received. You can close this tab.")
            done.set()

        def log_message(self, *a):
            pass

    srv = HTTPServer(("127.0.0.1", PORT), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return box, done, srv


def dump_result(obj):
    with open(RESULT, "a") as f:
        f.write(scrub(json.dumps(obj, indent=2, default=str, ensure_ascii=False)) + "\n")


async def main():
    app_id = sys.argv[1]
    url = f"https://mcp.atlassian.com/forge/{app_id}"
    open(STATUS, "w").close()
    if os.path.exists(RESULT):
        os.remove(RESULT)
    box, done, srv = start_listener()
    status(f"listener up on 127.0.0.1:{PORT}, callback path /callback")

    async def redirect_handler(auth_url: str):
        with open(URL_FILE, "w") as f:
            f.write(auth_url + "\n")
        status("authorization URL written to mcp-auth-url.txt; waiting for the browser consent")

    async def callback_handler():
        status(f"waiting up to {WAIT_SECONDS // 60} minutes for the callback")
        got = await asyncio.get_running_loop().run_in_executor(None, done.wait, WAIT_SECONDS)
        if not got:
            raise RuntimeError("timed out waiting for the OAuth callback")
        status("callback received; keys: " + ", ".join(sorted(box)))
        if "code" in box:
            secret_strings.add(box["code"])
        if "code" not in box:
            raise RuntimeError(f"no authorization code in callback: {sorted(box)} {box.get('error', '')} {box.get('error_description', '')}")
        return AuthorizationCodeResult(code=box["code"], state=box.get("state"), iss=box.get("iss"))

    provider = OAuthClientProvider(
        server_url=url,
        client_metadata=OAuthClientMetadata(
            client_name="decision-ledger smoke test",
            redirect_uris=[REDIRECT],
            grant_types=["authorization_code", "refresh_token"],
            response_types=["code"],
        ),
        storage=MemoryStorage(),
        redirect_handler=redirect_handler,
        callback_handler=callback_handler,
    )
    try:
        async with create_mcp_http_client(auth=provider) as http:
            async with streamable_http_client(url, http_client=http) as streams:
                async with ClientSession(streams[0], streams[1]) as session:
                    await session.initialize()
                    tools = await session.list_tools()
                    status("tools/list ok")
                    dump_result({"step": "tools/list", "tools": [t.model_dump() for t in tools.tools]})
                    for name, args in (
                        ("search-decisions", {"query": "database"}),
                        ("check-decision-conflicts", {"text": "Migrate the reporting service to MongoDB"}),
                    ):
                        try:
                            res = await session.call_tool(name, args)
                            dump_result({"step": f"tools/call {name}", "arguments": args, "result": res.model_dump()})
                            status(f"{name} returned, isError={getattr(res, 'isError', None)}")
                        except Exception as e:  # keep going so the other call is still tried
                            dump_result({"step": f"tools/call {name}", "arguments": args, "error": f"{type(e).__name__}: {e}"})
                            status(f"{name} raised {type(e).__name__}")
        status("done")
    except Exception as e:
        status(f"failed: {type(e).__name__}: {scrub(str(e))}")
        dump_result({"step": "failed", "error": f"{type(e).__name__}: {e}"})
    finally:
        srv.shutdown()


asyncio.run(main())
