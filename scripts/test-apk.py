"""Install the packaged release on a CI emulator and open a demo wallet via USB forwarding."""
import re
import subprocess
import time
import xml.etree.ElementTree as ET

def adb(*args):
    return subprocess.check_output(["adb", *args], text=True, timeout=100)

def find(label):
    for _ in range(24):
        try:
            adb("shell", "uiautomator", "dump", "/sdcard/veyra.xml")
            root = ET.fromstring(adb("exec-out", "cat", "/sdcard/veyra.xml"))
            for node in root.iter("node"):
                if label in (node.get("text", "") + node.get("content-desc", "")):
                    x, y, right, bottom = map(int, re.findall(r"\d+", node.get("bounds")))
                    return str((x + right) // 2), str((y + bottom) // 2)
        except (ET.ParseError, subprocess.CalledProcessError):
            pass
        time.sleep(1)
    print(adb("logcat", "-d", "-t", "100", "AndroidRuntime:E", "ReactNativeJS:E", "*:S"))
    raise AssertionError("Missing screen element " + label)

print(adb("install", "dist/veyra-demo.apk"))
adb("reverse", "tcp:8090", "tcp:8090")
adb("shell", "am", "start", "-W", "-n", "com.veyra.bank.demo/.MainActivity")
adb("shell", "input", "tap", *find("Открыть демо"))
find("Основной счёт")
adb("shell", "input", "tap", *find("Платежи"))
find("По телефону и СБП")
print("Standalone APK opened a demo account and switched to payments")
