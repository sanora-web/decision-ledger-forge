#!/usr/bin/env python3
"""Connects to the app's external MCP endpoint with a real MCP client (official Python SDK),
lists the tools and optionally calls one. Needs a browser step once: open the printed URL,
sign in to Atlassian, choose the site and approve. Nothing is stored on disk.

  python scripts/mcp_smoke.py <appId-uuid> [--call search-decisions '{"query":"database"}']

The callback listens on http://localhost:8765/callback.
"""
import asyncio, json, sys, threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse, parse_qs

from mcp import ClientSession
from mcp.client.auth import OAuthClientProvider, TokenStorage
from mcp.client.streamable_http import create_mcp_http_client, streamable_http_client
from mcp.shared.auth import AuthorizationCodeResult, OAuthClientInformationFull, OAuthClientMetadata, OAuthToken

PORT = 8765
REDIRECT = f"http://localhost:{PORT}/callback"


class MemoryStorage(TokenStorage):
    def __init__(self):
        self.tokens = None
        self.client_info = None

    async def get_tokens(self):
        return self.tokens

    async def set_tokens(self, tokens: OAuthToken):
        self.tokens = tokens

    async def get_client_info(self):
        return self.client_info

    async def set_client_info(self, client_info: OAuthClientInformationFull):
        self.client_info = client_info


def wait_for_callback():
    box = {}
    done = threading.Event()

    class H(BaseHTTPRequestHandler):
        def do_GET(self):
            q = parse_qs(urlparse(self.path).query)
            box.update({k: v[0] for k, v in q.items()})
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b"Done. You can close this tab.")
            done.set()

        def log_message(self, *a):
            pass

    srv = HTTPServer(("127.0.0.1", PORT), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return box, done, srv


async def main():
    app_id = sys.argv[1]
    call = None
    if "--call" in sys.argv:
        i = sys.argv.index("--call")
        call = (sys.argv[i + 1], json.loads(sys.argv[i + 2]) if len(sys.argv) > i + 2 else {})
    url = f"https://mcp.atlassian.com/forge/{app_id}"
    box, done, srv = wait_for_callback()

    async def redirect_handler(auth_url: str):
        print("OPEN THIS URL IN A BROWSER:", auth_url, flush=True)

    async def callback_handler():
        await asyncio.get_running_loop().run_in_executor(None, done.wait, 300)
        if "code" not in box:
            raise RuntimeError(f"no authorization code received: {sorted(box)}")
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
    async with create_mcp_http_client(auth=provider) as http:
        async with streamable_http_client(url, http_client=http) as streams:
            read, write = streams[0], streams[1]
            async with ClientSession(read, write) as session:
                await session.initialize()
                tools = await session.list_tools()
                print("TOOLS:", [t.name for t in tools.tools], flush=True)
                if call:
                    res = await session.call_tool(call[0], call[1])
                    print("RESULT:", json.dumps([c.model_dump() for c in res.content])[:3000], flush=True)
    srv.shutdown()


asyncio.run(main())
