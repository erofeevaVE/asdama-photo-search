"""Фрагмент веб-приложения ASDAMA для просмотра реализации HTTP-запроса."""

if __name__ == "__main__":
    raise SystemExit("Демонстрационная версия. Поисковый модуль и индекс не входят в комплект.")

import json
import time
from http.server import BaseHTTPRequestHandler
from io import BytesIO
from typing import Protocol
from urllib.parse import urlsplit

from PIL import Image, ImageOps

LIMIT = 12 * 1024 * 1024


class SearchService(Protocol):
    """Интерфейс модуля, подключённого в полной версии."""

    def search(self, picture: Image.Image) -> dict: ...


def decode(raw):
    with Image.open(BytesIO(raw), formats=["JPEG", "PNG", "WEBP"]) as img:
        if img.width * img.height > 25_000_000 or min(img.size) < 32:
            raise ValueError("Недопустимый размер изображения")
        return ImageOps.exif_transpose(img).convert("RGB")


class Handler(BaseHTTPRequestHandler):
    def send(self, body, mime="application/json", status=200):
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "public, max-age=3600" if mime.startswith("image/") else "no-store")
        self.send_header("Content-Security-Policy", "default-src 'self'; img-src 'self' blob:; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(body)

    base: SearchService
    stock: SearchService | None = None

    def do_POST(self):
        if urlsplit(self.path).path != "/api/search":
            return self.send({}, status=404)
        if self.headers.get("X-Search") != "photo":
            return self.send({}, status=403)
        collection = self.stock if urlsplit(self.path).query == "stock" else self.base
        if collection is None:
            return self.send({"error": "Отчёт ещё не загружен"}, status=503)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= LIMIT:
                return self.send({"error": "Нужен файл до 12 МБ"}, status=413)
            picture = decode(self.rfile.read(length))
        except (ValueError, SyntaxError, OSError, Image.DecompressionBombError):
            return self.send({"error": "Выберите JPEG, PNG или WebP от 32 пикселей до 25 Мп"}, status=400)
        started = time.monotonic()
        result = collection.search(picture)
        result["ms"] = round((time.monotonic() - started) * 1000)
        self.send(result)
