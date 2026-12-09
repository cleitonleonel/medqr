"""Extração segura do IP real do cliente atrás de proxy reverso (Nginx / Cloudflare)."""
from __future__ import annotations

import ipaddress

from fastapi import Request

from app.core.config import get_settings

_TRUSTED_NETWORKS = (
    ipaddress.ip_network("127.0.0.0/8"),
    ipaddress.ip_network("10.0.0.0/8"),
    ipaddress.ip_network("172.16.0.0/12"),
    ipaddress.ip_network("192.168.0.0/16"),
    ipaddress.ip_network("::1/128"),
    ipaddress.ip_network("fc00::/7"),
)


def _is_trusted_peer(host: str | None) -> bool:
    if not host:
        return False
    if host in ("testclient", "localhost"):
        return True
    try:
        addr = ipaddress.ip_address(host)
    except ValueError:
        return False
    return any(addr in net for net in _TRUSTED_NETWORKS)


def _valid_ip(raw: str | None) -> str | None:
    if not raw:
        return None
    candidate = raw.strip()
    if not candidate or len(candidate) > 45:
        return None
    try:
        return str(ipaddress.ip_address(candidate))
    except ValueError:
        return None


def get_client_ip(request: Request | None) -> str:
    """Retorna o IP real do cliente, aceitando headers de proxy apenas de peers locais/privados."""
    if request is None or request.client is None:
        return "?"
    peer = request.client.host or "?"
    if get_settings().trust_proxy_headers and _is_trusted_peer(peer):
        for header in ("cf-connecting-ip", "x-real-ip"):
            ip = _valid_ip(request.headers.get(header))
            if ip:
                return ip
        xff = request.headers.get("x-forwarded-for")
        if xff:
            first = _valid_ip(xff.split(",", 1)[0])
            if first:
                return first
    return peer
