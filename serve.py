"""Local web server for the Grayton site. Always revalidates files, so edits and new renders show up on refresh.
python grayton/serve.py [port]"""
import functools, http.server, os, socket, sys


def newest(path):
    """If OneDrive renamed a fresh render to '<name>-<PC>.jpg' and put an old one back, use the fresh one."""
    stem, ext = os.path.splitext(path)
    twin = f'{stem}-{socket.gethostname()}{ext}'
    try:
        if os.path.exists(twin) and (not os.path.exists(path) or os.path.getmtime(twin) > os.path.getmtime(path)):
            return twin
    except OSError:
        pass
    return path


class Handler(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        return newest(super().translate_path(path))

    def end_headers(self):
        ext = os.path.splitext(self.path.split('?')[0])[1].lower()
        if ext in ('.jpg', '.jpeg', '.png', '.webp', '.mp4', '.svg'):
            self.send_header('Cache-Control', 'public, max-age=300')
        else:
            self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def log_message(self, fmt, *args):
        if args and str(args[1] if len(args) > 1 else '')[:1] in ('4', '5'):
            super().log_message(fmt, *args)


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5178
    root = os.path.dirname(os.path.abspath(__file__))
    with http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(Handler, directory=root)) as s:
        print(f'Grayton: http://localhost:{port}', flush=True)
        s.serve_forever()
