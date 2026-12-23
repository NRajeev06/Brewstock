import struct
import zlib


def render_qr_png(value: str) -> bytes:
    import qrcode

    box_size = 10
    qr = qrcode.QRCode(version=1, box_size=box_size, border=4)
    qr.add_data(value)
    qr.make(fit=True)
    matrix = qr.get_matrix()
    side = len(matrix) * box_size
    # Grayscale 8-bit samples and PNG filter type zero for each scanline.
    image = b"".join(
        (b"\0" + b"".join((b"\0" if dark else b"\xff") * box_size for dark in row)) * box_size
        for row in matrix
    )
    header = struct.pack(">IIBBBBB", side, side, 8, 0, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", header) + _chunk(b"IDAT", zlib.compress(image)) + _chunk(b"IEND", b"")


def _chunk(kind: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
