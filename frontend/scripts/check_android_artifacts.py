"""Check packaged assets and native load alignment after Android signing."""
import json
import struct
import sys
from pathlib import Path
from zipfile import ZipFile


def verify_elf(name, data):
    if data[:4] != b"\x7fELF" or data[4] not in (1, 2) or data[5] != 1:
        raise ValueError(f"{name}: expected little-endian ELF")
    wide = data[4] == 2
    word = "<Q" if wide else "<I"
    offset = struct.unpack_from(word, data, 32 if wide else 28)[0]
    size, count = struct.unpack_from("<HH", data, 54 if wide else 42)
    loads = 0
    for i in range(count):
        header = offset + i * size
        if struct.unpack_from("<I", data, header)[0] != 1:  # PT_LOAD
            continue
        loads += 1
        alignment = struct.unpack_from(word, data, header + (48 if wide else 28))[0]
        if alignment < 16384 or alignment & (alignment - 1):
            raise ValueError(f"{name}: unsupported load alignment {alignment}")
    if not loads:
        raise ValueError(f"{name}: no load segments")


def inspect(path):
    prefix = "base/" if path.suffix == ".aab" else ""
    web = {}
    with ZipFile(path) as archive:
        config = json.loads(archive.read(prefix + "assets/capacitor.config.json"))
        if config["appId"] != "in.crimesafe.journey" or config["android"]["loggingBehavior"] != "none":
            raise ValueError(f"{path.name}: check ID and native logging")
        for name in archive.namelist():
            if name.endswith((".jks", ".p12", ".dpapi", ".keystore", ".pem")):
                raise ValueError(f"{path.name}: unexpected key material at {name}")
            if name.endswith(".so"):
                verify_elf(name, archive.read(name))
            if name.startswith(prefix + "assets/public/") and not name.endswith("/"):
                web[name.removeprefix(prefix)] = archive.read(name)
    if "assets/public/index.html" not in web:
        raise ValueError(f"{path.name}: web app missing")
    return web


if __name__ == "__main__":
    if len(sys.argv) < 3:
        raise SystemExit("Provide the release APK and AAB and optionally the debug APK")
    reference = inspect(Path(sys.argv[1]))
    for file in sys.argv[2:]:
        if inspect(Path(file)) != reference:
            raise ValueError(f"{file}: packaged web assets differ")
    print(f"Verified native ELF alignment and {len(reference)} matching web assets in {len(sys.argv)-1} packages.")
