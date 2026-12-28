"""Check the single certificate emitted by apksigner verify --print-certs-pem."""
import base64
import hashlib
import sys

RELEASE_SHA256 = "bc75eade936c810b14697831e92c04a843a4d185019464db876c3cb7aee042d1"


def certificate_sha256(report: bytes) -> str:
    # Build Tools 37 changed the human-readable signer labels. Only use the PEM.
    begin = b"-----BEGIN CERTIFICATE-----"
    end = b"-----END CERTIFICATE-----"
    if report.count(begin) != 1 or report.count(end) != 1:
        raise ValueError("Expected a single Android signing certificate")
    body = report[report.index(begin) + len(begin):report.index(end)]
    der = base64.b64decode(b"".join(body.split()), validate=True)
    if not der:
        raise ValueError("Empty Android signing certificate")
    return hashlib.sha256(der).hexdigest()


if __name__ == "__main__":
    if certificate_sha256(sys.stdin.buffer.read()) != RELEASE_SHA256:
        sys.exit("Unexpected Android signing certificate")
