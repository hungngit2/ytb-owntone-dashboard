"""Media player entity."""
from __future__ import annotations

import random
from datetime import datetime
from typing import Any

from homeassistant.components.media_player import (
    BrowseMedia,
    MediaPlayerEntity,
    MediaPlayerEntityFeature,
    MediaPlayerState,
    MediaType,
    RepeatMode,
    SearchMedia,
    SearchMediaQuery,
)
from homeassistant.components.media_player.const import MediaClass
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_validation as cv, entity_platform
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.update_coordinator import CoordinatorEntity
from homeassistant.util import dt as dt_util
import voluptuous as vol

from .api import YtbApiError
from .const import DOMAIN
from .coordinator import YtbCoordinator

STATE_MAP = {"play": MediaPlayerState.PLAYING, "pause": MediaPlayerState.PAUSED}
REPEAT_TO_HA = {"off": RepeatMode.OFF, "all": RepeatMode.ALL, "one": RepeatMode.ONE}
HA_TO_REPEAT = {v: k for k, v in REPEAT_TO_HA.items()}


def _parse_duration(text: str) -> int | None:
    try:
        secs = 0
        for part in text.split(":"):
            secs = secs * 60 + int(part)
        return secs
    except ValueError:
        return None


def _is_youtube(text: str) -> bool:
    return "youtube.com/" in text or "youtu.be/" in text


async def async_setup_entry(hass, entry, async_add_entities) -> None:
    async_add_entities([YtbMediaPlayer(entry.runtime_data, entry.entry_id)])
    platform = entity_platform.async_get_current_platform()
    platform.async_register_entity_service(
        "add_to_playlist",
        {vol.Required("playlist"): cv.string, vol.Required("url"): cv.string},
        "async_add_to_playlist",
    )


class YtbMediaPlayer(CoordinatorEntity[YtbCoordinator], MediaPlayerEntity):
    _attr_has_entity_name = True
    _attr_name = None
    _attr_media_content_type = MediaType.MUSIC
    _attr_supported_features = (
        MediaPlayerEntityFeature.PLAY
        | MediaPlayerEntityFeature.PAUSE
        | MediaPlayerEntityFeature.STOP
        | MediaPlayerEntityFeature.NEXT_TRACK
        | MediaPlayerEntityFeature.PREVIOUS_TRACK
        | MediaPlayerEntityFeature.SEEK
        | MediaPlayerEntityFeature.VOLUME_SET
        | MediaPlayerEntityFeature.SHUFFLE_SET
        | MediaPlayerEntityFeature.REPEAT_SET
        | MediaPlayerEntityFeature.PLAY_MEDIA
        | MediaPlayerEntityFeature.BROWSE_MEDIA
        | MediaPlayerEntityFeature.SEARCH_MEDIA
    )

    def __init__(self, coordinator: YtbCoordinator, entry_id: str) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = entry_id
        self._attr_device_info = DeviceInfo(identifiers={(DOMAIN, entry_id)}, name="YouTube OwnTone")

    # --- state ---------------------------------------------------------
    @property
    def _data(self) -> dict[str, Any]:
        return self.coordinator.data or {}

    @property
    def _current(self) -> dict[str, Any] | None:
        return self._data.get("current")

    @property
    def state(self) -> MediaPlayerState:
        return STATE_MAP.get(self._data.get("state"), MediaPlayerState.IDLE)

    @property
    def volume_level(self) -> float:
        return int(self._data.get("volume", 0)) / 100

    @property
    def shuffle(self) -> bool:
        return bool(self._data.get("shuffle"))

    @property
    def repeat(self) -> RepeatMode:
        return REPEAT_TO_HA.get(self._data.get("repeat", "off"), RepeatMode.OFF)

    @property
    def media_title(self) -> str | None:
        return (self._current or {}).get("title")

    @property
    def media_artist(self) -> str | None:
        return (self._current or {}).get("channel")

    @property
    def media_image_url(self) -> str | None:
        return (self._current or {}).get("thumbnail") or None

    @property
    def media_image_remotely_accessible(self) -> bool:
        return True

    @property
    def media_content_id(self) -> str | None:
        return (self._current or {}).get("webpage_url")

    @property
    def media_duration(self) -> int | None:
        ms = int(self._data.get("length_ms") or 0)
        if ms > 0:
            return ms // 1000
        return _parse_duration((self._current or {}).get("duration_string", "")) if self._current else None

    @property
    def media_position(self) -> int | None:
        if self._current is None:
            return None
        return int(self._data.get("progress_ms", 0)) // 1000

    @property
    def media_position_updated_at(self) -> datetime | None:
        if self.state != MediaPlayerState.PLAYING:
            return None
        return self.coordinator.last_position_update

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {
            "queue_length": len(self._data.get("queue", [])),
            "queue_index": self._data.get("current_index"),
        }

    # --- transport -------------------------------------------------------
    async def _call(self, coro) -> None:
        try:
            await coro
        except YtbApiError as err:
            raise HomeAssistantError(str(err)) from err
        await self.coordinator.async_request_refresh()

    async def async_media_play(self) -> None:
        await self._call(self.coordinator.client.resume())

    async def async_media_pause(self) -> None:
        await self._call(self.coordinator.client.pause())

    async def async_media_stop(self) -> None:
        await self._call(self.coordinator.client.stop())

    async def async_media_seek(self, position: float) -> None:
        await self._call(self.coordinator.client.seek(int(position)))

    async def async_set_volume_level(self, volume: float) -> None:
        await self._call(self.coordinator.client.set_volume(round(volume * 100)))

    async def async_set_shuffle(self, shuffle: bool) -> None:
        await self._call(self.coordinator.client.set_shuffle(shuffle))

    async def async_set_repeat(self, repeat: RepeatMode) -> None:
        await self._call(self.coordinator.client.set_repeat(HA_TO_REPEAT[repeat]))

    async def _step(self, delta: int) -> None:
        queue = self._data.get("queue", [])
        idx = int(self._data.get("current_index", -1))
        if not queue or idx < 0:
            return
        if self.shuffle and len(queue) > 1 and delta > 0:
            new = random.choice([i for i in range(len(queue)) if i != idx])
        else:
            new = idx + delta
            if new >= len(queue):
                new = 0 if self.repeat == RepeatMode.ALL else None
            elif new < 0:
                new = len(queue) - 1 if self.repeat == RepeatMode.ALL else 0
        if new is None:
            await self._call(self.coordinator.client.stop())
        else:
            await self._call(
                self.coordinator.client.play_queue(
                    queue, new, self.shuffle, HA_TO_REPEAT[self.repeat]
                )
            )

    async def async_media_next_track(self) -> None:
        await self._step(1)

    async def async_media_previous_track(self) -> None:
        await self._step(-1)

    # --- play / browse / search ------------------------------------------
    async def _resolve_items(self, media_id: str) -> tuple[list[dict[str, Any]], int]:
        """media_id forms: <youtube url> | playlist:<name>[:<index>] | queue:<index>."""
        client = self.coordinator.client
        if media_id.startswith("playlist:"):
            _, _, rest = media_id.partition(":")
            name, sep, idx = rest.rpartition(":")
            if not sep or not idx.isdigit():
                name, idx = rest, "0"
            for pl in await client.playlists():
                if pl.get("name") == name:
                    return pl.get("items", []), int(idx)
            raise ValueError(f"Playlist not found: {name}")
        if media_id.startswith("queue:"):
            return self._data.get("queue", []), int(media_id.split(":", 1)[1])
        if _is_youtube(media_id):
            if "list=" in media_id and "/playlist" in media_id:
                items = await client.resolve_playlist(media_id)
                if items:
                    return items, 0
            item = await client.resolve_url(media_id)
            if item.get("webpage_url"):
                return [item], 0
        raise ValueError(f"Cannot play: {media_id}")

    async def async_play_media(self, media_type: str, media_id: str, **kwargs: Any) -> None:
        items, index = await self._resolve_items(media_id)
        await self._call(self.coordinator.client.play_queue(items, index, self.shuffle, HA_TO_REPEAT[self.repeat]))

    async def async_add_to_playlist(self, playlist: str, url: str) -> None:
        item = await self.coordinator.client.resolve_url(url)
        await self.coordinator.client.playlist_add_item(playlist, item)

    @staticmethod
    def _track(item: dict[str, Any], media_id: str) -> BrowseMedia:
        return BrowseMedia(
            title=item.get("title", "?"),
            media_class=MediaClass.MUSIC,
            media_content_id=media_id,
            media_content_type=MediaType.MUSIC,
            can_play=True,
            can_expand=False,
            thumbnail=item.get("thumbnail") or None,
        )

    async def async_browse_media(
        self, media_content_type: str | None = None, media_content_id: str | None = None
    ) -> BrowseMedia:
        client = self.coordinator.client
        if media_content_id in (None, "", "root"):
            return BrowseMedia(
                title="YouTube OwnTone",
                media_class=MediaClass.DIRECTORY,
                media_content_id="root",
                media_content_type="library",
                can_play=False,
                can_expand=True,
                children=[
                    BrowseMedia(
                        title="Playlists", media_class=MediaClass.DIRECTORY,
                        media_content_id="playlists", media_content_type="library",
                        can_play=False, can_expand=True,
                    ),
                    BrowseMedia(
                        title="Current queue", media_class=MediaClass.DIRECTORY,
                        media_content_id="queue", media_content_type="library",
                        can_play=False, can_expand=True,
                    ),
                ],
            )
        if media_content_id == "playlists":
            children = [
                BrowseMedia(
                    title=pl.get("name", "?"), media_class=MediaClass.PLAYLIST,
                    media_content_id=f"plist:{pl.get('name')}", media_content_type="library",
                    can_play=True, can_expand=True,
                )
                for pl in await client.playlists()
            ]
            return BrowseMedia(
                title="Playlists", media_class=MediaClass.DIRECTORY, media_content_id="playlists",
                media_content_type="library", can_play=False, can_expand=True, children=children,
            )
        if media_content_id == "queue":
            children = [
                self._track(it, f"queue:{i}") for i, it in enumerate(self._data.get("queue", []))
            ]
            return BrowseMedia(
                title="Current queue", media_class=MediaClass.DIRECTORY, media_content_id="queue",
                media_content_type="library", can_play=False, can_expand=True, children=children,
            )
        if media_content_id.startswith("plist:"):
            name = media_content_id[6:]
            items: list[dict[str, Any]] = []
            for pl in await client.playlists():
                if pl.get("name") == name:
                    items = pl.get("items", [])
            return BrowseMedia(
                title=name, media_class=MediaClass.PLAYLIST, media_content_id=media_content_id,
                media_content_type="library", can_play=True, can_expand=True,
                children=[self._track(it, f"playlist:{name}:{i}") for i, it in enumerate(items)],
            )
        raise ValueError(f"Unknown media: {media_content_id}")

    async def async_search_media(self, query: SearchMediaQuery) -> SearchMedia:
        try:
            items = await self.coordinator.client.search(query.search_query)
        except YtbApiError:
            items = []
        results = [self._track(it, it["webpage_url"]) for it in items if it.get("webpage_url")]
        return SearchMedia(result=results)
