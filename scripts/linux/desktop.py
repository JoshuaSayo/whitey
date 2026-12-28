"""Drive the unpackaged Linux app. See the linux-native job for isolation."""
import base64
import contextlib
import hashlib
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
from tempfile import TemporaryDirectory
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[2]
BOARDS = ROOT / "website/boards"
BINARY = ROOT / "src-tauri/target/debug/whitey"
HANDWRITING = ROOT / "src-tauri/models/sample.json"
SCRIPT = Path(__file__).with_name("trial.js").read_text()
APP_ID = "io.github.joshuasayo.whitey"
DRIVER = "http://127.0.0.1:4444"


def get(path, body=None, method=None):
    data = json.dumps(body).encode() if body is not None else None
    req = Request(DRIVER + path, data, {"Content-Type": "application/json"}, method=method)
    try:
        with urlopen(req, timeout=100) as response:
            return json.load(response)["value"]
    except HTTPError as error:
        raise RuntimeError(error.read().decode()[:1200]) from error


def wait(check, description, seconds=20):
    until = time.monotonic() + seconds
    while time.monotonic() < until:
        if result := check():
            return result
        time.sleep(.1)
    raise TimeoutError(description)


def xdo(*args):
    return subprocess.check_output(["xdotool", *map(str, args)], timeout=10, text=True).strip()


def activate():
    window = xdo("search", "--onlyvisible", "--name", "Whitey").splitlines()[-1]
    xdo("windowactivate", "--sync", window)
    return window


def press_close():
    """The window manager starts with the app. A key sent before it has given the window
    focus is lost, so wait for that first."""
    def focused():
        with contextlib.suppress(subprocess.SubprocessError, IndexError):
            return activate()

    wait(focused, "focused window before closing it")
    xdo("key", "--clearmodifiers", "alt+F4")


def draw():
    window = activate()
    xdo("mousemove", "--window", window, 510, 400, "mousedown", 1)
    try:
        for i in range(14):
            xdo("mousemove", "--window", window, 510 + 10*i, 400 + i*3)
    finally:
        xdo("mouseup", 1)


@contextlib.contextmanager
def started(*args):
    with subprocess.Popen(args) as proc:
        try:
            yield proc
        finally:
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(5)
                except subprocess.TimeoutExpired:
                    proc.kill()


class Desktop:
    def __init__(self, output, small=None, command=(BINARY,), extra='', version=None):
        self.start = time.monotonic()
        self.out = output
        options = {"webkitgtk:browserOptions": {"binary": str(command[0]), "args": list(command[1:])}}
        session = get("/session", {"capabilities": {"alwaysMatch": options}})
        self.url = "/session/" + session["sessionId"]
        print(session["capabilities"])
        get(self.url + "/timeouts", {"script": 90000})
        settings = {"out": str(output), "full": str(small), "boards": str(BOARDS)}
        try:
            wait(lambda: self.js("return !!window.whitey"), "Whitey startup")
            self.js(SCRIPT + "\n" + extra, settings)
            ready = self.step("ready")
            current = json.loads((ROOT / "package.json").read_bytes())["version"]
            assert ready["version"] == (version or current)
            # An earlier release opened before the upgrade may not read handwriting.
            assert ready["recognition"] or ready["version"] != current
            self.launch_ms = round((time.monotonic() - self.start) * 1000)
            print("Launch through editable board (ms)", self.launch_ms)
        except Exception:
            self.diagnostics()
            raise

    def js(self, code, *args):
        return get(self.url + "/execute/sync", {"script": code, "args": args})

    def step(self, name, *args):
        print("Checking", name)
        script = """
          const [name, args, done] = arguments;
          window.trial[name](...args).then(value => done({ok:true, value: value ?? null}),
            err => done({ok:false, error:String(err), stack:err?.stack}));
        """
        result = get(self.url + "/execute/async", {"script": script, "args": [name, args]})
        if not result["ok"]:
            raise RuntimeError(result)
        print("PASS", name, result["value"])
        return result["value"]

    def screenshot(self, name):
        (self.out / (name + ".png")).write_bytes(base64.b64decode(get(self.url + "/screenshot")))

    def diagnostics(self):
        with contextlib.suppress(Exception):
            print(self.js("return document.body?.innerText.slice(-1200)"))
            self.screenshot("failure")

    def stop(self):
        # Exercise the real window handler. Do not use Quit as a substitute for save.
        def closed():
            return subprocess.call(["pgrep", "-x", "whitey"], stdout=subprocess.DEVNULL) == 1

        press_close()
        try:
            wait(closed, "the first key press closes the window", 6)
        except TimeoutError:
            # Xvfb sometimes loses the key. Whitey ignores a second request while it is still working
            # on the first, so a close that is stuck in the app fails below all the same.
            print("NOTE the window is still open, pressing the key once more. Active window:",
                  subprocess.run(["xdotool", "getactivewindow", "getwindowname"], capture_output=True, text=True).stdout.strip())
            press_close()
            wait(closed, "the window must close after a successful retry")
        with contextlib.suppress(RuntimeError):
            get(self.url, method="DELETE")


def seed(data, config):
    for directory in (data / "assets", config):
        directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    (config / "settings.json").write_text(json.dumps({"tourDone": True, "autoUpdate": False}))
    doc = json.loads((BOARDS / "Whitey-Night-Class.whitey").read_bytes())
    for name, encoded in doc.pop("assets").items():
        raw = base64.b64decode(encoded, validate=True)
        assert Path(name).name == name and hashlib.sha256(raw).hexdigest() == Path(name).stem
        (data / "assets" / name).write_bytes(raw)
    (data / "workspace.whitey").write_text(json.dumps(doc))


def profile(home):
    data = home / "boards"
    config = home / "config" / APP_ID
    seed(data, config)
    (home / "run").mkdir(mode=0o700)
    os.environ.update(HOME=str(home), XDG_CONFIG_HOME=str(config.parent), XDG_DATA_HOME=str(home / "data"),
                      XDG_CACHE_HOME=str(home / "cache"), XDG_RUNTIME_DIR=str(home / "run"),
                      GDK_BACKEND="x11", LIBGL_ALWAYS_SOFTWARE="1", TAURI_WEBVIEW_AUTOMATION="true",
                      WHITEY_DATA_DIR=str(data))
    return data


def media_and_ink(app, data):
    for figure in ("hand", "body"):
        app.step("pose", figure)
        app.screenshot(figure)
    app.step("record")
    draw()
    formats = app.step("replay")
    assert "gif" in formats
    for kind in formats:
        app.step("exportClip", kind)
        raw = (app.out / ("test." + kind)).read_bytes()
        assert len(raw) > 1000
        assert {"gif": raw.startswith(b"GIF8"), "mp4": raw[4:8] == b"ftyp",
                "webm": raw.startswith(bytes.fromhex("1a45dfa3"))}[kind]
    app.step("paste")
    png = (ROOT / "src-tauri/icons/32x32.png").read_bytes()
    clip = ["xclip", "-selection", "clipboard", "-t", "image/png"]
    subprocess.run([*clip, "-i"], input=png, check=True, stdout=subprocess.DEVNULL,
                   stderr=subprocess.DEVNULL, timeout=10)
    assert subprocess.check_output([*clip, "-o"], timeout=10) == png
    # Confirm that both X11 and the WebView receive this clipboard operation.
    print("Verified PNG in X11 clipboard", len(png))
    app.js("""
        window.clipEvents = [];
        document.addEventListener('keydown', e => {
          if (e.key.toLowerCase() === "v") window.clipEvents.push({ctrl: e.ctrlKey, focus: document.hasFocus()});
        }, true);
        document.addEventListener('paste', e => {
          const c = e.clipboardData;
          window.clipEvents.push({trusted:e.isTrusted, types:[...c.types], files:c.files.length,
            items:[...c.items].map(i => i.type), target:e.target.tagName});
        }, true);
    """)
    xdo("key", "--clearmodifiers", "ctrl+v")
    try:
        app.step("drop")
        assert (data / "assets" / (hashlib.sha256(png).hexdigest() + ".png")).read_bytes() == png
    finally:
        print("Clipboard events", app.js("return window.clipEvents"))
    draw()
    app.step("annotated")
    app.screenshot("annotation")
    app.step("organize")
    app.screenshot("organized")


def handwriting(app):
    """The bundled reader, with networking off. One word from each written line."""
    samples = json.loads(HANDWRITING.read_text())
    for sample, word in zip(samples, ("ramen", "lola", "flower", "meeting"), strict=True):
        assert word in sample["text"].lower()
        sample["find"] = word
    app.step("handwriting", samples)
    app.screenshot("handwriting")
    app.step("clearHandwriting")


def check(app, data, small):
    app.step("night")
    app.screenshot("night")
    handwriting(app)
    # Launch a second process with a relative board path. It must exit after the
    # first process accepts the file. Use a copy so the shipped example stays intact.
    filename = "Second launch.whitey"
    board = app.out / filename
    board.write_bytes((BOARDS / "Whitey-Paper-Flight.whitey").read_bytes())
    subprocess.run([BINARY, filename], cwd=app.out, timeout=20, check=True)
    app.step("forwardedPaper")
    assert board.read_bytes() == (BOARDS / "Whitey-Paper-Flight.whitey").read_bytes()
    print("PASS second launch delivered Paper Flight to the original window")
    app.screenshot("paper")
    media_and_ink(app, data)
    app.step("capacity")
    assert [p.name for p in small.iterdir()] == ["original.whitey"]
    assert (small / "original.whitey").read_text() == "intact"
    app.step("primary")
    workspace = data / "workspace.whitey"
    last = workspace.read_bytes()
    try:
        data.chmod(0o555)
        app.step("denied")
        press_close()
        app.step("stay")
        app.screenshot("kept-open")
        assert workspace.read_bytes() == last
    finally:
        data.chmod(0o700)
    app.step("retry")


def driver_ready():
    try:
        return get("/status")["ready"]
    except OSError:
        return False


def run(home, small, out):
    assert os.geteuid() and {name for _, name in socket.if_nameindex()} == {"lo"}
    assert small.is_mount() and os.statvfs(small).f_blocks * os.statvfs(small).f_frsize <= 2097152
    print("WebKitGTK", subprocess.check_output(["pkg-config", "--modversion", "webkit2gtk-4.1"], text=True).strip())
    data = profile(home)
    with started("openbox", "--sm-disable"), started("WebKitWebDriver", "--port=4444"):
        wait(driver_ready, "WebKitWebDriver")
        for phase in ("edit", "recover"):
            app = Desktop(out, small)
            try:
                if phase == "edit":
                    check(app, data, small)
                else:
                    app.step("recovered")
                    app.screenshot("restored")
                    assert any(p.read_bytes() == b"interrupted" for p in data.glob("workspace.corrupt-*.whitey"))
                    app.step("handoff")
                    app.screenshot("handoff")
                    assert app.step("archive") == 137
                    with ZipFile(out / "all.whiteybackup") as backup:
                        assert backup.testzip() is None
                        packed = set(backup.namelist())
                    assert {"whitey-backup.json", "whitey-extras.json", "boards/main.whitey"} <= packed
                    assert any(name.startswith("assets/") for name in packed)
                app.stop()
            except Exception:
                app.diagnostics()
                raise
            saved = json.loads((data / "workspace.whitey").read_bytes())
            assert len(saved["items"]) == 137 and saved["items"][-1]["text"] == "After retry"
            if phase == "edit":
                original = saved["items"]
                # Both broken files belong only to the disposable profile.
                (data / "workspace.whitey").write_bytes(b"interrupted")
                (data / "workspace.previous.whitey").write_bytes(b"incomplete")
                wait(driver_ready, "WebDriver after closing")
            else:
                assert saved["items"] == original
        print("PASS native restart and exact recovery of all 137 items")


if __name__ == "__main__":
    with TemporaryDirectory(prefix="whitey-") as tmp:
        run(Path(tmp), Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve())
