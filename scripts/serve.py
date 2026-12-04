# AURUM STUDIO 開発用サーバー：127.0.0.1 だけで待ち受け、キャッシュさせない
import http.server, socketserver, sys, os

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8580
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
                      '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm',
                      '.mp3': 'audio/mpeg', '.txt': 'text/plain; charset=utf-8'}
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
    def log_message(self, fmt, *args):
        pass

class S(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True

with S(('127.0.0.1', PORT), H) as srv:
    print(f'AURUM STUDIO: http://127.0.0.1:{PORT}', flush=True)
    srv.serve_forever()
