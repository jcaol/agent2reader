"""A picture and a PDF for the demo KBs, made here: no file to ship, nobody's rights to ask for."""

import struct
import zlib


def bars_png(values: list[int], width: int = 640, height: int = 260) -> bytes:
    """A bar chart without words; `values` in percent, the last one in another colour."""
    paper, ink, last, line = (250, 250, 247), (92, 124, 150), (201, 111, 61), (214, 214, 208)
    slot = width // len(values)
    rows = bytearray()
    for y in range(height):
        level = (height - 20 - y) * 100 // (height - 40)
        rows.append(0)  # no filter
        for x in range(width):
            i, inside = min(x // slot, len(values) - 1), slot // 5 <= x % slot < slot - slot // 5
            colour = (last if i == len(values) - 1 else ink) if inside and 0 <= level < values[i] else line if level in (0, 50) else paper
            rows += bytes(colour)
    chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))  # noqa: E731
    head = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", zlib.compress(bytes(rows), 9)) + chunk(b"IEND", b"")


def page_pdf(text: str) -> bytes:
    """One page with one line of (ASCII) text."""
    draw = f"BT /F1 20 Tf 60 760 Td ({text}) Tj ET".encode("ascii")
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n%s\nendstream" % (len(draw), draw), b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out, places = bytearray(b"%PDF-1.4\n"), []
    for number, body in enumerate(objects, 1):
        places.append(len(out))
        out += b"%d 0 obj\n%s\nendobj\n" % (number, body)
    table = b"".join(b"%010d 00000 n \n" % at for at in places)
    return bytes(out) + b"xref\n0 %d\n0000000000 65535 f \n%strailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (
        len(objects) + 1, table, len(objects) + 1, len(out))
