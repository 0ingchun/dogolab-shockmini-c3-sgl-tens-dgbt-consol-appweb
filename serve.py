"""Loopback-only static Boost console; no device commands are sent by this server."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript'}
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 8769), partial(Handler, directory=str(Path(__file__).parent))) as server:
        print('dogolab-shockmini-c3-sgl-tens-dgbt-consol-appweb: http://127.0.0.1:8769/', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
