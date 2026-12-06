"""Async client for the dashboard's backend.php."""
from __future__ import annotations

import json
from typing import Any

import aiohttp


class YtbApiError(Exception):
    """Backend unreachable or returned an error."""


class YtbAuthError(YtbApiError):
    """Token rejected."""


# Backend actions the Lovelace card may invoke through the websocket proxy.
ALLOWED_ACTIONS = frozenset({
    "api_state", "search", "resolve_url", "resolve_mix_playlist", "play_queue",
    "owntone_pause", "owntone_resume", "stop", "seek", "owntone_volume",
    "set_shuffle", "set_repeat", "set_auto_advance", "queue_play_next",
    "queue_reorder", "playlists_list", "playlist_add_item", "playlist_add_items",
    "playlist_set_items", "playlist_remove_item", "playlist_rename", "playlist_delete",
})


class YtbApiClient:
    def __init__(self, session: aiohttp.ClientSession, url: str, token: str) -> None:
        self._session = session
        self._endpoint = url.rstrip("/") + "/backend.php"
        self._headers = {"X-API-Token": token} if token else {}

    async def _post(self, action: str, **data: Any) -> Any:
        payload = {"action": action, **{k: str(v) for k, v in data.items()}}
        try:
            async with self._session.post(
                self._endpoint,
                data=payload,
                headers=self._headers,
                timeout=aiohttp.ClientTimeout(total=150),
            ) as resp:
                if resp.status in (401, 403):
                    raise YtbAuthError("Invalid token")
                text = await resp.text()
        except (aiohttp.ClientError, TimeoutError) as err:
            raise YtbApiError(str(err)) from err
        try:
            return json.loads(text)
        except ValueError as err:
            raise YtbApiError(f"Bad response: {text[:100]}") from err

    async def call(self, action: str, params: dict[str, Any] | None = None) -> Any:
        if action not in ALLOWED_ACTIONS:
            raise YtbApiError(f"Action not allowed: {action}")
        return await self._post(action, **(params or {}))

    async def state(self) -> dict[str, Any]:
        data = await self._post("api_state")
        if not isinstance(data, dict) or "state" not in data:
            raise YtbApiError("Unexpected state response")
        return data

    async def search(self, query: str) -> list[dict[str, Any]]:
        data = await self._post("search", q=query)
        return data.get("items", []) if isinstance(data, dict) else []

    async def resolve_url(self, url: str) -> dict[str, Any]:
        return await self._post("resolve_url", url=url)

    async def resolve_playlist(self, url: str) -> list[dict[str, Any]]:
        data = await self._post("resolve_mix_playlist", url=url)
        return data.get("items", []) if isinstance(data, dict) else []

    async def playlists(self) -> list[dict[str, Any]]:
        data = await self._post("playlists_list")
        return data if isinstance(data, list) else []

    async def play_queue(self, items: list[dict[str, Any]], index: int,
                         shuffle: bool = False, repeat: str = "off") -> None:
        await self._post("play_queue", items=json.dumps(items),
                         startIndex=index, shuffle=int(shuffle))
        if repeat != "off":
            await self.set_repeat(repeat)
        if shuffle:
            await self.set_shuffle(True)

    async def pause(self) -> None:
        await self._post("owntone_pause")

    async def resume(self) -> None:
        await self._post("owntone_resume")

    async def stop(self) -> None:
        await self._post("stop")

    async def seek(self, seconds: int) -> None:
        await self._post("seek", seconds=seconds)

    async def set_volume(self, volume: int) -> None:
        await self._post("owntone_volume", volume=volume)

    async def set_shuffle(self, on: bool) -> None:
        await self._post("set_shuffle", shuffle=int(on))

    async def set_repeat(self, mode: str) -> None:
        await self._post("set_repeat", repeat=mode)

    async def set_auto_advance(self, on: bool) -> None:
        await self._post("set_auto_advance", auto_advance=int(on))

    async def playlist_add_item(self, name: str, item: dict[str, Any]) -> None:
        await self._post(
            "playlist_add_item",
            name=name,
            webpage_url=item.get("webpage_url", ""),
            title=item.get("title", ""),
            thumbnail=item.get("thumbnail", ""),
            duration_string=item.get("duration_string", ""),
            channel=item.get("channel", ""),
        )
