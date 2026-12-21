"""Shared helpers for the OsNit collector agents (stdlib only).

Every agent is a module in agents/ with NAME, FILES (the snapshot files it writes in data/), SOURCE (where it reads) and
run(ctx) -> (outputs, rows), where outputs maps a file name to a dict (written as JSON) or str (written as text). ctx.get
is the only way an agent reaches the network, so the tests can hand it recorded answers instead (tests/fixtures).
"""
from __future__ import annotations

import gzip
import json
import os
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Callable

UA = "OsNit-collector/1.0 (+https://github.com/Logankenney/OsNit)"


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def iso(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def http_get(url: str, headers: dict | None = None, timeout: int = 60, data: bytes | None = None, tries: int = 3,
             deadline: float | None = None) -> bytes:
    """GET (or POST when data is given) with a polite User-Agent and two retries with backoff on 429/5xx. A gzip reply
    (asked for by an agent that sends Accept-Encoding: gzip, as Digitraffic requires) is unpacked by Ctx. With a
    deadline (epoch seconds, set by the runner for each agent) no attempt outlives it and nothing is retried past it,
    so one slow publisher cannot hold the whole build (the run of 2026-12-14 was cancelled that way)."""
    h = {"User-Agent": UA, "Accept": "*/*"}
    h.update(headers or {})
    last: Exception | None = None
    for attempt in range(tries):
        if deadline is not None:
            left = deadline - time.time()
            if left <= 1:
                break
            timeout = max(1, min(timeout, int(left)))
        try:
            req = urllib.request.Request(url, data=data, headers=h, method="POST" if data is not None else "GET")
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            last = e
            if e.code not in (429, 500, 502, 503, 504):
                raise
        except (urllib.error.URLError, TimeoutError) as e:
            last = e
        if attempt + 1 < tries and (deadline is None or time.time() + 3 * (attempt + 1) < deadline):
            time.sleep(3 * (attempt + 1))
    raise last if last else TimeoutError("out of time for this agent")


def tcp_read(host: str, port: int, seconds: float, max_bytes: int = 40_000_000) -> bytes:
    """Read a raw TCP stream (an open AIS feed sends NMEA lines) for up to `seconds`, then close it."""
    import socket
    end, chunks, got = time.time() + seconds, [], 0
    with socket.create_connection((host, port), timeout=20) as s:
        while time.time() < end and got < max_bytes:
            s.settimeout(max(1.0, min(10.0, end - time.time())))
            try:
                b = s.recv(65536)
            except TimeoutError:
                continue   # a quiet moment on the feed; the loop ends at `end`
            except OSError:
                break
            if not b:
                break
            chunks.append(b)
            got += len(b)
    return b"".join(chunks)


@dataclass
class Ctx:
    get: Callable[..., bytes] = http_get
    env: dict = field(default_factory=lambda: dict(os.environ))
    now: datetime = field(default_factory=utcnow)
    sleep: Callable[[float], None] = time.sleep
    stream: Callable[..., bytes] = tcp_read   # (host, port, seconds) -> bytes; the tests hand in recorded lines
    deadline: float | None = None   # set by the runner for each agent: epoch seconds after which it must stop

    def left(self) -> float:
        """Seconds this agent has left (a large number when the runner set no deadline)."""
        return 1e9 if self.deadline is None else self.deadline - time.time()

    def body(self, url: str, **kw) -> bytes:
        if self.deadline is not None:
            if self.left() <= 1:
                raise TimeoutError("out of time for this agent")
            kw["deadline"] = self.deadline
        b = self.get(url, **kw)
        return gzip.decompress(b) if b[:2] == b"\x1f\x8b" else b

    def json(self, url: str, **kw):
        # NOAA sometimes pads a file with NUL bytes, which a strict parser refuses
        return json.loads(self.body(url, **kw).decode("utf-8").rstrip("\x00 \r\n\t"))

    def text(self, url: str, **kw) -> str:
        return self.body(url, **kw).decode("utf-8", "replace")


class Unavailable(Exception):
    """An agent cannot run (for example its key is not set): written as {"status": <status>, "note": ...}, not a failure."""

    def __init__(self, status: str, note: str):
        super().__init__(note)
        self.status, self.note = status, note
