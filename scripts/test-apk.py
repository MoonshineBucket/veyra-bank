"""Install the packaged release on a CI emulator and open a demo wallet over USB or HTTPS."""
import os
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

SCREENS = Path("dist/screens")


def adb(*args):
    return subprocess.check_output(["adb", *args], text=True, timeout=100)


def capture(name):
    SCREENS.mkdir(parents=True, exist_ok=True)
    (SCREENS / f"{name}.png").write_bytes(
        subprocess.check_output(["adb", "exec-out", "screencap", "-p"], timeout=30)
    )


def find(label):
    visible = []
    for _ in range(12):
        try:
            adb("shell", "uiautomator", "dump", "/sdcard/veyra.xml")
            root = ET.fromstring(adb("exec-out", "cat", "/sdcard/veyra.xml"))
            visible = []
            for node in root.iter("node"):
                text = " ".join((node.get("text", ""), node.get("content-desc", ""))).strip()
                if text:
                    visible.append(text[:100])
                if label in text:
                    x, y, right, bottom = map(int, re.findall(r"\d+", node.get("bounds")))
                    return str((x + right) // 2), str((y + bottom) // 2)
        except (ET.ParseError, subprocess.CalledProcessError) as error:
            print("Waiting for UI", error)
        time.sleep(1)
    print("Visible labels", visible[:30])
    raise AssertionError("Missing screen element " + label)


print(adb("install", "dist/veyra-demo.apk"))
if not os.environ.get("VEYRA_SERVER"):
    adb("reverse", "tcp:8090", "tcp:8090")
adb("shell", "wm", "dismiss-keyguard")
adb("logcat", "-c")
try:
    print(adb("shell", "am", "start", "-W", "-n", "com.veyra.bank.demo/.MainActivity"))
    adb("shell", "input", "tap", *find("Открыть демо"))
    find("Основной счёт")
    capture("home")
    adb("shell", "input", "tap", *find("Платежи"))
    find("По телефону и СБП")
    capture("payments")
    adb("shell", "input", "tap", *find("История"))
    adb("shell", "input", "tap", *find("Аналитика"))
    adb("shell", "input", "tap", *find("По месяцам"))
    find("Поступило")
    capture("months")
    print("Standalone APK opened a demo account, payments and monthly analytics")
except Exception:
    capture("failure")
    print(adb("logcat", "-b", "crash", "-d")[:5000])
    print(adb("logcat", "-d", "AndroidRuntime:E", "ReactNativeJS:I", "ReactNative:W",
              "ExpoModulesCore:W", "*:S")[-4500:])
    raise
