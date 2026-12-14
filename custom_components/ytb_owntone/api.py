"""Async client for the dashboard's backend.php (and optional YouTube Data API v3)."""
from __future__ import annotations

import json
import re
from typing import Any

import aiohttp

# Backend actions the Lovelace card may invoke through the websocket proxy.
ALLOWED_ACTIONS = frozenset({
    "api_state", "search", "get_suggestions", "last_search", "cache_search", "resolve_url", "resolve_mix_playlist",
    "play_queue", "owntone_pause", "owntone_resume", "stop", "seek", "owntone_volume",
    "set_shuffle", "set_repeat", "set_auto_advance", "queue_play_next",
    "queue_reorder", "playlists_list", "playlist_add_item", "playlist_add_items",
    "playlist_set_items", "playlist_remove_item", "playlist_rename", "playlist_delete",
})

_ISO_DUR_RE = re.compile(r"^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$")
_ACTION_TIMEOUTS: dict[str, float] = {
    "api_state": 5.0,
    "last_search": 5.0,
    "cache_search": 5.0,
    "playlists_list": 5.0,
    "resolve_mix_playlist": 40.0,
    "resolve_url": 135.0,
    "play_queue": 135.0,
    "search": 35.0,
}


def _fmt_iso_duration(iso: str) -> str:
    m = _ISO_DUR_RE.match(iso or "")
    if not m:
        return ""
    h, mins, s = (int(x or 0) for x in m.groups())
    if h:
        return f"{h}:{mins:02d}:{s:02d}"
    return f"{mins}:{s:02d}"


class YtbApiError(Exception):
    """Backend unreachable or returned an error."""


class YtbAuthError(YtbApiError):
    """Token rejected."""


class YtbApiClient:
    def __init__(
        self,
        session: aiohttp.ClientSession,
        url: str,
        token: str,
        youtube_api_key: str = "",
    ) -> None:
        self._session = session
        self._endpoint = url.rstrip("/") + "/backend.php"
        self._headers = {"X-API-Token": token} if token else {}
        self._youtube_api_key = youtube_api_key.strip()

    async def _post(self, action: str, **data: Any) -> Any:
        payload = {"action": action, **{k: str(v) for k, v in data.items()}}
        try:
            async with self._session.post(
                self._endpoint,
                data=payload,
                headers=self._headers,
                timeout=aiohttp.ClientTimeout(total=_ACTION_TIMEOUTS.get(action, 15.0)),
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

    async def get_suggestions(self, query: str) -> list[str]:
        q = query.strip()
        if not q:
            return []
        try:
            async with self._session.get(
                self._endpoint,
                params={"action": "get_suggestions", "q": q},
                headers=self._headers,
                timeout=aiohttp.ClientTimeout(total=5),
            ) as resp:
                if resp.status != 200:
                    return []
                data = json.loads(await resp.text())
        except (aiohttp.ClientError, TimeoutError, ValueError):
            return []
        if isinstance(data, list) and len(data) > 1 and isinstance(data[1], list):
            return [str(x) for x in data[1][:8]]
        return []

    async def _yt_api_search(self, query: str) -> list[dict[str, Any]]:
        params = {
            "key": self._youtube_api_key,
            "part": "snippet",
            "type": "video",
            "maxResults": "20",
            "q": query,
        }
        async with self._session.get(
            "https://www.googleapis.com/youtube/v3/search",
            params=params,
            timeout=aiohttp.ClientTimeout(total=10),
        ) as resp:
            data = await resp.json()
        if "error" in data:
            raise YtbApiError(data["error"].get("message", "YouTube API error"))
        raw_items = data.get("items") or []
        video_ids = [
            it["id"]["videoId"]
            for it in raw_items
            if isinstance(it.get("id"), dict) and it["id"].get("videoId")
        ]
        durations: dict[str, str] = {}
        if video_ids:
            async with self._session.get(
                "https://www.googleapis.com/youtube/v3/videos",
                params={
                    "key": self._youtube_api_key,
                    "part": "contentDetails",
                    "id": ",".join(video_ids),
                },
                timeout=aiohttp.ClientTimeout(total=10),
            ) as vresp:
                vdata = await vresp.json()
            for vit in vdata.get("items") or []:
                vid = vit.get("id")
                iso = (vit.get("contentDetails") or {}).get("duration", "")
                if vid and iso:
                    durations[vid] = _fmt_iso_duration(iso)
        results: list[dict[str, Any]] = []
        for it in raw_items:
            vid = (it.get("id") or {}).get("videoId")
            sn = it.get("snippet") or {}
            if not vid:
                continue
            thumbs = sn.get("thumbnails") or {}
            thumb = (thumbs.get("medium") or thumbs.get("default") or {}).get("url", "")
            results.append({
                "title": sn.get("title", ""),
                "webpage_url": f"https://www.youtube.com/watch?v={vid}",
                "duration_string": durations.get(vid, ""),
                "thumbnail": thumb,
                "channel": sn.get("channelTitle", ""),
            })
        return results

    async def call(self, action: str, params: dict[str, Any] | None = None) -> Any:
        if action not in ALLOWED_ACTIONS:
            raise YtbApiError(f"Action not allowed: {action}")
        p = params or {}
        if action == "get_suggestions":
            return await self.get_suggestions(str(p.get("q", "")))
        if action == "search" and self._youtube_api_key:
            items = await self.search(str(p.get("q", "")))
            return {"status": "ok", "items": items}
        return await self._post(action, **p)

    async def state(self) -> dict[str, Any]:
        data = await self._post("api_state")
        if not isinstance(data, dict) or "state" not in data:
            raise YtbApiError("Unexpected state response")
        return data

    async def search(self, query: str) -> list[dict[str, Any]]:
        if self._youtube_api_key:
            try:
                return await self._yt_api_search(query)
            except (aiohttp.ClientError, TimeoutError, ValueError, YtbApiError):
                pass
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
