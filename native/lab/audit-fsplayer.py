"""Inspect the published FSPlayer device slice before considering it for the Lab."""
import hashlib
import plistlib
import struct
import sys
from pathlib import Path
from zipfile import ZipFile

ARCHIVE_SHA256 = "4bfde37f1d184c1f12c71141c665f9c0dbd9153a14f065d598f4e4ebf583d08e"
FRAMEWORK = "FSPlayer.xcframework/ios-arm64/FSPlayer.framework/"

path = Path(sys.argv[1])
with path.open("rb") as archive_file:
    digest = hashlib.file_digest(archive_file, "sha256").hexdigest()
if digest != ARCHIVE_SHA256:
    raise SystemExit(f"Unexpected FSPlayer archive SHA-256: {digest}")

with ZipFile(path) as archive:
    manifest = plistlib.loads(archive.read(FRAMEWORK + "Info.plist"))
    binary = archive.read(FRAMEWORK + "FSPlayer")
    if not archive.getinfo(FRAMEWORK + "default.metallib").file_size:
        raise SystemExit("Missing compiled Metal shaders")

magic, cpu_type, _, _, command_count = struct.unpack_from("<5I", binary)
if (magic, cpu_type) != (0xFEEDFACF, 0x0100000C):
    raise SystemExit("Expected a thin ARM64 Mach-O")

offset = 32
platform_versions = []
dependencies = []
for _ in range(command_count):
    command, size = struct.unpack_from("<2I", binary, offset)
    if command == 0x32:  # LC_BUILD_VERSION
        platform_versions.append(struct.unpack_from("<2I", binary, offset + 8))
    if command in (0xC, 0x80000018, 0x8000001F, 0x80000023, 0x20):
        name_offset = struct.unpack_from("<I", binary, offset + 8)[0]
        name = binary[offset + name_offset:offset + size].partition(b"\x00")[0]
        dependencies.append(name.decode("utf-8"))
    offset += size

if platform_versions != [(2, 12 << 16)] or manifest["MinimumOSVersion"] != "12.0":
    raise SystemExit("Expected iPhoneOS 12.0 in the Mach-O and framework plist")
if manifest["CFBundleShortVersionString"] != "1.1.4":
    raise SystemExit("Expected FSPlayer 1.1.4")
if any("vlc" in name.lower() for name in dependencies):
    raise SystemExit("Unexpected VLC dependency in the FSPlayer binary")

print(f"Pinned FSPlayer 1.1.4 framework, ARM64, iOS 12.0, {len(binary):,} bytes")
print("Linked dependencies:")
print("\n".join(dependencies))
