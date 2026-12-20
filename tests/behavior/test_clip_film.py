"""主轴成片预览：按全片时间跨段播放，morph 转场在真实页面渲染出角标。"""
from __future__ import annotations

from clip_scene import INTRO2_FILE, INTRO_FILE, call, open_clip, wait_disk_clip


def test_main_axis_film_plays_across_clips_with_morph(clip_app, writer):
    page, errors = clip_app
    assert call(page, "setClipDuration", 1.5)["ok"] is True
    wait_disk_clip(writer, INTRO_FILE, lambda d: d["duration"] == 1.5)
    assert open_clip(page, INTRO2_FILE)["id"] == "intro-2"
    assert call(page, "setClipDuration", 1.5)["ok"] is True
    wait_disk_clip(writer, INTRO2_FILE, lambda d: d["duration"] == 1.5)
    assert call(page, "setClipTransition", {"kind": "morph", "dur": 0.9})["ok"] is True
    wait_disk_clip(writer, INTRO2_FILE, lambda d: d.get("transitionIn") == {"kind": "morph", "dur": 0.9})

    page.locator(".clip-tl-back").click()
    page.wait_for_selector('[data-testid="clip-film-stage"]')
    page.wait_for_function(
        "() => document.querySelector('[data-testid=\"clip-toolbar-time\"]')?.textContent?.includes('/ 3.00s')"
    )
    stage = page.locator('[data-testid="clip-film-stage"]')
    assert stage.get_attribute("data-clip") == "intro-2"
    assert page.locator('[data-testid="clip-toolbar-time"]').text_content().strip().startswith("1.50 /")

    page.click('[data-testid="clip-play"]')
    page.wait_for_selector('[data-testid="film-transition-badge"][data-kind="morph"]', timeout=5000)
    assert page.locator('[data-testid="clip-play"]').text_content() == "暂停"
    page.wait_for_selector('[data-testid="film-transition-badge"]', state="detached", timeout=5000)
    page.wait_for_function(
        "() => document.querySelector('[data-testid=\"clip-play\"]')?.textContent === '播放'", timeout=5000
    )

    # 点主轴（默认时间轨视图）第一块回到全片开头，再播放应从头开始
    page.locator('[data-testid="clip-gtl-clip"]').first.click()
    page.wait_for_function(
        "() => (document.querySelector('[data-testid=\"clip-toolbar-time\"]')?.textContent ?? '').trim().startsWith('0.00 /')"
    )
    assert errors == []


def test_main_axis_film_plays_reveal_transition(clip_app, writer):
    page, errors = clip_app
    assert call(page, "setClipDuration", 1.5)["ok"] is True
    wait_disk_clip(writer, INTRO_FILE, lambda d: d["duration"] == 1.5)
    assert open_clip(page, INTRO2_FILE)["id"] == "intro-2"
    assert call(page, "setClipDuration", 1.5)["ok"] is True
    wait_disk_clip(writer, INTRO2_FILE, lambda d: d["duration"] == 1.5)
    assert call(page, "setClipTransition", {"kind": "reveal", "dur": 0.9})["ok"] is True
    wait_disk_clip(writer, INTRO2_FILE, lambda d: d.get("transitionIn") == {"kind": "reveal", "dur": 0.9})

    page.locator(".clip-tl-back").click()
    page.wait_for_selector('[data-testid="clip-film-stage"]')
    page.wait_for_function(
        "() => document.querySelector('[data-testid=\"clip-toolbar-time\"]')?.textContent?.includes('/ 3.00s')"
    )
    page.click('[data-testid="clip-play"]')
    badge = page.wait_for_selector('[data-testid="film-transition-badge"][data-kind="reveal"]', timeout=5000)
    assert "圆形揭示" in (badge.text_content() or "")
    page.wait_for_selector('[data-testid="film-transition-badge"]', state="detached", timeout=5000)
    assert errors == []