"""Test only an ephemeral user's actual installation, never a developer profile."""
import contextlib
import hashlib
import json
import os
from pathlib import Path
import socket
import statistics
import subprocess
import sys
from tempfile import TemporaryDirectory
import time

from desktop import APP_ID, Desktop, driver_ready, get, handwriting, media_and_ink, seed, started, wait, xdo

PRIVATE = Path.home() / ".var/app" / APP_ID
DATA = PRIVATE / "data" / APP_ID / "boards"
EXTRA = Path(__file__).with_suffix(".js").read_text()
LAUNCH = ("/usr/bin/flatpak", "run", "--user", "--unset-env=WHITEY_DATA_DIR",
          "--env=TAURI_WEBVIEW_AUTOMATION=true", "--env=LIBGL_ALWAYS_SOFTWARE=1", APP_ID)


def output(*cmd):
    return subprocess.check_output(cmd, text=True, timeout=60).strip()


def installed():
    return output("flatpak", "info", "--user", "--show-commit", APP_ID)


def root_check(fresh):
    if not __debug__ or not os.geteuid() or os.environ.get("WHITEY_DISPOSABLE") != "1":
        raise RuntimeError("Requires an isolated, unprivileged desktop with assertions enabled")
    if fresh:
        assert not DATA.exists() and not (PRIVATE / "config" / APP_ID / "settings.json").exists()
    print("Flatpak", output("flatpak", "--version"), installed())
    permissions = output("flatpak", "info", "--user", "--show-permissions", APP_ID)
    assert "filesystems=" not in permissions, permissions
    print(permissions)
    if fresh:
        seed(DATA, PRIVATE / "config" / APP_ID)


@contextlib.contextmanager
def session(out, command=LAUNCH, version=None):
    wait(driver_ready, "available WebKitWebDriver")
    app = Desktop(out, command=command, extra=EXTRA, version=version)
    try:
        if command == LAUNCH:
            assert Path(app.step("location")) == DATA
        yield app
        app.stop()
    except Exception:
        app.diagnostics()
        raise


def picker(app, mode, path=None, replace=False):
    """Drive the real GTK portal using its keyboard interface under Xvfb."""
    def focus():
        try:
            return xdo("getactivewindow")
        except subprocess.CalledProcessError:
            return None

    main = wait(focus, "focused board")
    if mode == "return":
        app.step("startReturn")
    else:
        app.step("select", mode)
    try:
        dialog = wait(lambda: (w := focus()) and w != main and w, "document portal")
        print("Portal", mode, xdo("getwindowname", dialog))
        time.sleep(.3)
        if path is None:
            xdo("key", "Escape")
        else:
            # In Save mode the filename entry is focused. In Open mode Ctrl+L
            # exposes the same absolute-path entry.
            if mode in ("open", "read"):
                xdo("key", "ctrl+l")
            xdo("key", "ctrl+a")
            xdo("type", "--delay", "6", "--", str(path))
            time.sleep(.5)
            xdo("key", "Return")
            if replace:
                wait(lambda: (w := focus()) and w not in (dialog, main), "confirm replacement")
                xdo("key", "alt+r")
        wait(lambda: focus() == main, "return from the file chooser")
    except Exception:
        print("Visible windows", xdo("search", "--onlyvisible", "--name", ".", "getwindowname", "%@"))
        subprocess.run(["import", "-window", "root", str(app.out / "picker.png")], check=False)
        raise
    return app.step("receipt" if mode == "return" else "picked")


def compare(out):
    # Alternate launches on the same CPU, using the same packaged executable
    # outside its sandbox. Both profiles start with the same board and view.
    installed_path = Path(output("flatpak", "info", "--user", "--show-location", APP_ID))
    native = installed_path / "files/bin/whitey"
    assert native.is_file() and os.access(native, os.X_OK)
    controls = out.parent / "native-test"
    controls.mkdir()
    seed(controls / "boards", controls / "config" / APP_ID)
    command = ("/usr/bin/env", f"WHITEY_DATA_DIR={controls}/boards", f"XDG_CONFIG_HOME={controls}/config",
               f"XDG_DATA_HOME={controls}/data", f"XDG_CACHE_HOME={controls}/cache", str(native))
    runs = {"native": [], "flatpak": []}
    for key in ("native", "flatpak", "flatpak", "native", "native", "flatpak"):
        with session(out, command if key == "native" else LAUNCH) as app:
            metrics = app.step("night")
            runs[key].append(dict(launchMs=app.launch_ms, **metrics))
    (out / "performance.json").write_text(json.dumps(runs, indent=2))
    for key, results in runs.items():
        print("Median", key, {m: statistics.median(r[m] for r in results)
                              for m in ("launchMs", "renderP95Ms")})


def workspace_hash():
    return hashlib.sha256((DATA / "workspace.whitey").read_bytes()).hexdigest()


def prepare(out, previous):
    with session(out, version=previous) as app:
        app.step("guestEdit")
    state = {"before": installed(), "workspace": workspace_hash()}
    (out / "upgrade.json").write_text(json.dumps(state))


def acceptance(out, version):
    state = json.loads((out / "upgrade.json").read_text())
    print("Upgrade", state["before"], "->", installed())
    assert state["before"] != installed() and state["workspace"] == workspace_hash()
    directory = Path.home() / "WhiteyQA"
    directory.mkdir()
    original = directory / "WindowsQA - Whitey 408B-4988-E0CF.whitey"
    original.write_bytes((out.parent / "windows.whitey").read_bytes())
    before = original.read_bytes()
    source = json.loads(before)
    assert output("flatpak", "info", "--user", "--file-access=" + str(original), APP_ID) == "hidden"
    linkage = output("flatpak", "run", "--user", "--command=ldd", APP_ID, "/app/bin/whitey")
    (out / "libraries.txt").write_text(linkage)
    assert "not found" not in linkage and "webkit2gtk-4.1" in linkage
    with session(out, version=version) as app:
        app.step("guestRestart")
        app.js("window.whitey.editor.commit(window.whitey.editor.items.slice(0,-1),'Remove QA note')")
    compare(out)
    with session(out) as app:
        app.step("night", True)
        app.screenshot("linux")
        assert picker(app, "cancel") is None
        origin = picker(app, "open", original)
        assert "/doc/" in origin and origin.endswith("/" + original.name), origin
        tab = app.step("accept")
        assert tab.isalnum() and tab != "main"
        copy = directory / "A copy.whitey"
        picker(app, "copy", copy)
        assert json.loads(copy.read_bytes())["items"] == source["items"]
        app.step("editCopy")
        picker(app, "copy", copy, replace=True)
        opened = picker(app, "read", copy)
        assert "/doc/" in opened["path"] and opened["count"] == 138 and opened["last"] == "Back from Linux"
        picture = directory / "Paper.png"
        assert picker(app, "png", picture) == picture.name
        assert picture.read_bytes().startswith(b"\x89PNG\r\n\x1a\n") and picture.stat().st_size > 10000
        (out / picture.name).write_bytes(picture.read_bytes())
        app.screenshot("installed")
    # Interrupted writes to the two disposable files force backup recovery.
    saved = DATA / "boards" / (tab + ".whitey")
    expected = json.loads(saved.read_bytes())["items"]
    assert expected[:-1] == source["items"] and len(expected) == 138
    saved.write_bytes(b"interrupted")
    saved.with_suffix(".previous.whitey").write_bytes(b"partial")
    with session(out) as app:
        app.step("restored", tab)
        reopened = picker(app, "read", copy)
        assert reopened["count"] == 138 and reopened["last"] == "Back from Linux"
        assert any(p.read_bytes() == b"interrupted" for p in saved.parent.glob(tab + ".corrupt-*.whitey"))
        returned = directory / "Return.whitey"
        code = picker(app, "return", returned)
        raw = returned.read_bytes()
        short = hashlib.sha256(raw).hexdigest()[:12].upper()
        assert code == "-".join((short[:4], short[4:8], short[8:]))
        copy = json.loads(raw)
        assert copy["items"] == expected and copy["assets"] == source["assets"]
        assert copy.get("spots") == source.get("spots") and original.read_bytes() == before
        (out / ("Linux - Whitey " + code + ".whitey")).write_bytes(raw)
        print("PASS Windows to Flatpak and back", code, len(expected), "items", len(copy["assets"]), "pictures")

    # Exercise the bundled WebKit and available encoders too. Only the clip
    # destination is preselected, inside this disposable app's private folder.
    private = DATA / "qa-output"
    private.mkdir()
    try:
        with session(private) as app:
            handwriting(app)
            media_and_ink(app, DATA)
    finally:
        for file in private.iterdir():
            if file.is_file() and file.suffix in {".png", ".gif", ".webm", ".mp4"}:
                (out / file.name).write_bytes(file.read_bytes())


def guest():
    # Exercise the same save and restart on both display backends.
    driver = next(path for path in Path("/usr").rglob("WebKitWebDriver") if os.access(path, os.X_OK))
    with TemporaryDirectory() as directory, started(str(driver), "--port=4444"):
        for stage in ("guestEdit", "guestRestart"):
            wait(driver_ready, "WebKitWebDriver", 45)
            app = Desktop(Path(directory), command=LAUNCH, extra=EXTRA)
            assert Path(app.step("location")) == DATA
            if stage == "guestEdit":
                app.step("night")
            app.step(stage)
            assert json.loads((DATA / "workspace.whitey").read_bytes())["items"][-1]["text"] == "Saved inside the Flatpak"
            # Ending a driver session can leave the sandbox running. Ask the
            # real Tauri close listener to save and close the window first.
            app.js("""
                setTimeout(() => window.__TAURI_INTERNALS__.invoke("plugin:event|emit", {
                  event: "tauri://close-requested", payload: null
                }), 80)
            """)
            wait(lambda: subprocess.call(["pgrep", "-x", "whitey"], stdout=subprocess.DEVNULL) == 1,
                 "guest exited")
            with contextlib.suppress(RuntimeError):
                get(app.url, method="DELETE")
            print("Guest closed", stage, os.environ["GDK_BACKEND"])
    # Private saves can work even when the desktop cannot open an external
    # board. Check the live service here. Ubuntu drives the actual dialog.
    version = output("busctl", "--user", "get-property", "org.freedesktop.portal.Desktop",
                     "/org/freedesktop/portal/desktop", "org.freedesktop.portal.FileChooser", "version")
    kind, number = version.split()
    assert kind == "u" and int(number) >= 1, version
    print("Guest backend", os.environ["GDK_BACKEND"], "FileChooser", number)


if __name__ == "__main__":
    guest_mode = sys.argv[1:] == ["--guest"]
    if not guest_mode:
        assert len(sys.argv) == 4 and sys.argv[2] in ("--before", "--after")
        assert {n for _, n in socket.if_nameindex()} == {"lo"}
    root_check(guest_mode or sys.argv[2] == "--before")
    os.environ.update(LIBGL_ALWAYS_SOFTWARE="1", TAURI_WEBVIEW_AUTOMATION="true")
    if guest_mode:
        guest()
    else:
        with started("openbox", "--sm-disable"), started("WebKitWebDriver", "--port=4444"):
            check = prepare if sys.argv[2] == "--before" else acceptance
            check(Path(sys.argv[1]).resolve(), sys.argv[3])
