"""写盘请求检测辅助工具：数「一次工具行为改变」发了几次写盘请求。

为什么要它：绘画台的滑杆口径是「拖动只改本地预览，松手才写一条盘（一次编辑 = 一步撤销）」。
只看画面或只看最终磁盘内容，发现不了拖动中每帧 POST、或者松手后失焦又补写一次——
这类问题只有数请求次数才看得出来。

用法（配合 conftest 的 `app` / `writer` 夹具）：

    watch = WriteWatch(page, writer["url"])
    with watch.during(0, "拖动填色透明度（拖动中）"):
        ... 拖动若干步 ...
    with watch.during(1, "松手提交"):
        page.mouse.up()
    watch.expect(1, "整个拖动过程")

写盘请求 = 发往 writer 的 POST / PUT / PATCH / DELETE（GET / OPTIONS 是读）。
次数与预期不符时抛 `WriteCountError`（`AssertionError` 子类），消息里带实际请求路径。
"""
from __future__ import annotations

from contextlib import contextmanager
from dataclasses import dataclass
from urllib.parse import urlparse

WRITE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


@dataclass(frozen=True)
class WriteRecord:
    """一次写盘请求。"""

    method: str
    path: str
    url: str

    def __str__(self) -> str:
        return f"{self.method} {self.path}"


class WriteCountError(AssertionError):
    """写盘请求次数与预期不符。"""


def _origin(url: str) -> str:
    parsed = urlparse(url)
    return f"{parsed.scheme}://{parsed.netloc}"


class WriteWatch:
    """挂在 Playwright page 上的写盘监听器。

    - `writer_url` 给了就只数发往这个 origin 的写请求（忽略 dev server / 数据 URL 等噪声）；
      不给就数页面上所有非 GET/HEAD/OPTIONS 请求。
    - `writes` / `count` 是相对最近一次 `reset()` 的；`mark()` / `since(mark)` 给需要
      并发标记两段时用（`during` 走的就是它）。
    """

    def __init__(self, page, writer_url: str | None = None):
        self._page = page
        self._origin = _origin(writer_url) if writer_url else None
        self._records: list[WriteRecord] = []
        self._baseline = 0
        page.on("request", self._on_request)

    def _on_request(self, request) -> None:
        if request.method.upper() not in WRITE_METHODS:
            return
        if self._origin is not None and _origin(request.url) != self._origin:
            return
        parsed = urlparse(request.url)
        self._records.append(WriteRecord(request.method.upper(), parsed.path, request.url))

    def detach(self) -> None:
        """摘掉监听（可重复调用）。"""
        try:
            self._page.remove_listener("request", self._on_request)
        except Exception:
            pass

    def reset(self) -> None:
        """把计数基线挪到当前：之后 `count` / `writes` / `expect` 只看这之后的请求。"""
        self._baseline = len(self._records)

    def mark(self) -> int:
        return len(self._records)

    def since(self, mark: int) -> list[WriteRecord]:
        return list(self._records[mark:])

    @property
    def writes(self) -> list[WriteRecord]:
        return self.since(self._baseline)

    @property
    def count(self) -> int:
        return len(self.writes)

    def expect(self, expected: int, label: str = "行为", mark: int | None = None) -> None:
        """断言写盘次数正好是 `expected`，否则抛 `WriteCountError`。"""
        records = self.since(self._baseline if mark is None else mark)
        if len(records) == expected:
            return
        got = "、".join(str(record) for record in records) if records else "无"
        raise WriteCountError(
            f"{label}：预期写盘 {expected} 次，实际 {len(records)} 次（{got}）"
        )

    @contextmanager
    def during(self, expected: int, label: str = "行为"):
        """包住一段行为，离开时校验这段里恰好写了 `expected` 次盘。"""
        mark = self.mark()
        yield self
        self.expect(expected, label, mark=mark)


@contextmanager
def watch_writes(page, writer_url: str | None = None):
    """上下文管理器：`with watch_writes(page, writer["url"]) as watch: ...`，退出时摘监听。"""
    watch = WriteWatch(page, writer_url)
    try:
        yield watch
    finally:
        watch.detach()