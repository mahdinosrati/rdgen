from pathlib import Path
import shutil
import sys


def edit(file, old, new):
    path = Path(file)
    text = path.read_text(encoding="utf8")
    if old not in text:
        raise ValueError(f"Unexpected source in {file}: {old[:45]}")
    path.write_text(text.replace(old, new, 1), encoding="utf8")


def section(file, start, end, replacement):
    text = Path(file).read_text(encoding="utf8")
    pos = text.index(start)
    edit(file, text[pos:text.index(end, pos)], replacement)


version = sys.argv[2] if len(sys.argv) > 2 else "2.0.0"
major, minor, patch = map(int, version.split("."))
build = major * 10000 + minor * 100 + patch
rust = "src/common.rs"
if sys.argv[1] != "windows":
    edit("Cargo.toml", 'version = "1.5.5"', f'version = "{version}"')
    edit("Cargo.lock", 'name = "rustdesk"\nversion = "1.5.5"', f'name = "rustdesk"\nversion = "{version}"')
    edit(rust, "5Qbwsde3unUcJBtrx9ZkvUmwFNoExHzpryHuPUdqlWM=", "51gzKsdemxQ75d3C79FOVhb7gHOTSXNIGJ+CpS3JH9Q=")
    section(rust, "pub fn load_custom_client() {", "\n}", '''pub fn load_custom_client() {
    read_custom_client(include_str!("bamdad.cfg").trim());''')
    edit("flutter/android/app/build.gradle", 'applicationId "com.carriez.flutter_hbb"', 'applicationId "com.mahdinosrati.bamdaddesk"')
    edit("flutter/android/app/src/main/AndroidManifest.xml", 'android:label="RustDesk"', 'android:label="BamdadDesk"')
    edit("flutter/ios/Runner/Info.plist", "<string>RustDesk</string>", "<string>BamdadDesk</string>")
    for f in ["flutter/ios/Runner.xcodeproj/project.pbxproj", "flutter/macos/Runner/Configs/AppInfo.xcconfig"]:
        p = Path(f)
        p.write_text(p.read_text().replace("com.carriez.flutterHbb", "com.mahdinosrati.bamdaddesk"))

else:
    edit("libs/portable/Cargo.toml", 'version = "1.5.5"', f'version = "{version}"')
    edit("Cargo.lock", 'name = "rustdesk-portable-packer"\nversion = "1.5.5"',
         f'name = "rustdesk-portable-packer"\nversion = "{version}"')

edit("flutter/pubspec.yaml", "version: 1.5.5+73", f"version: {version}+{build}")
section(rust, "pub fn check_software_update() {", "    let opt =", "pub fn check_software_update() {\n")
for tail in ["]", ', ""]']:
    edit(rust, '["rustdesk", "rustdesk", "releases", "tag", release_id' + tail,
         '["mahdinosrati", "BamdadDesk", "releases", "tag", release_id' + tail)
section(rust, "    let resp: hbb_common::VersionCheckResponse", "    let release_id =", '''    let resp: serde_json::Value = serde_json::from_slice(&bytes)?;
    let response_url = resp["html_url"].as_str().ok_or_else(|| anyhow!("Missing release URL"))?.to_owned();
''')
section(rust, "    let (request, url) =\n        hbb_common::version_check_request", "    let proxy_conf", '''    let url = "https://api.github.com/repos/mahdinosrati/BamdadDesk/releases/latest".to_string();
''')
for _ in range(2):
    edit(rust, "client.post(&url).json(&request)", 'client.get(&url).header("User-Agent", "BamdadDesk")')
edit("flutter/lib/common.dart", "void checkUpdate() {\n  if (!isWeb) {\n    if (!bind.isCustomClient()) {", "void checkUpdate() {\n  if (!isWeb) {\n    {")
assets = Path(__file__).with_name("bamdad-assets")
for name in ("Dastkhat-Regular.ttf", "Dastkhat-OFL.txt"):
    shutil.copyfile(assets / name, Path("flutter/assets") / name)
edit("flutter/pubspec.yaml", "    - family: GestureIcons", """    - family: Dastkhat
      fonts:
        - asset: assets/Dastkhat-Regular.ttf
    - family: GestureIcons""")
if sys.argv[1] == "mobile":
    for icon in assets.glob("mipmap-*/*.png"):
        shutil.copyfile(icon, Path("flutter/android/app/src/main/res") / icon.parent.name / icon.name)

edit("flutter/lib/common.dart", "Widget loadLogo() => const _Logo();", """Widget loadLogo() => const Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        _Logo(),
        Padding(
          padding: EdgeInsets.fromLTRB(12, 6, 12, 8),
          child: FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(
              'واحد فناوری اطلاعات بامداد خوارزمی',
              textDirection: TextDirection.rtl,
              maxLines: 1,
              softWrap: false,
              style: TextStyle(fontFamily: 'Dastkhat', fontSize: 12),
            ),
          ),
        ),
      ],
    );""")
home = "flutter/lib/desktop/pages/desktop_home_page.dart"
section(home, "    if (!bind.isCustomClient() &&\n        updateUrl.", "    if (systemError.isNotEmpty)", '''    if (!isCardClosed && updateUrl.startsWith('https://github.com/mahdinosrati/BamdadDesk/releases/tag/')) {
      final installed = (isWindows || isMacOS) && bind.mainIsInstalled();
      return buildInstallCard(
          "Status",
          "${translate("new-version-of-{${bind.mainGetAppNameSync()}}-tip")} (${bind.mainGetNewVersion()}).",
          installed ? 'Update' : 'Download',
          () async {
            if (installed) {
              await handleUpdate(updateUrl);
            } else {
              await launchUrl(Uri.parse(updateUrl));
            }
          },
          closeButton: true);
    }
''')
mobile = "flutter/lib/mobile/pages/connection_page.dart"
edit(mobile, "if (!bind.isCustomClient() && !isIOS)", "if (!isWeb)")
section(mobile, "final url = 'https://rustdesk.com/download'", "await launchUrl(Uri.parse(url));", "final url = updateUrl;\n              ")

artifact = "src/updater/artifact.rs"
edit(artifact, "github.com/rustdesk/rustdesk/releases/download/{release_id}",
     "github.com/mahdinosrati/BamdadDesk/releases/download/{release_id}")
edit(artifact, 'owner != "rustdesk"', 'owner != "mahdinosrati"')
edit(artifact, 'repo != "rustdesk"', 'repo != "BamdadDesk"')
metadata = "src/update_metadata.rs"
edit(metadata, 'key_id: "2026-ed25519-main"', 'key_id: "bamdad-1"')
section(metadata, "    public_key: [\n", "    ],", "    public_key: [\n        229, 222, 12, 190, 215, 82, 37, 122, 59, 183, 240, 129, 70, 66, 121, 60, 146, 90, 148, 144, 235, 0, 119, 38, 145, 126, 38, 78, 218, 126, 194, 167,\n")
edit("src/flutter_ffi.rs", "is_msi_installed()? && !crate::is_custom_client();",
     "is_msi_installed()?;")
edit("flutter/lib/common.dart", "        bind.mainGetSoftwareUpdateUrl();",
     """        bind.mainGetSoftwareUpdateUrl();
        if (isWindows || isMacOS) {
          Timer.periodic(const Duration(hours: 6), (_) => bind.mainGetSoftwareUpdateUrl());
        }""")
