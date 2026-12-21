from pathlib import Path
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


rust = "src/common.rs"
if sys.argv[1] != "windows":
    edit("Cargo.toml", 'version = "1.5.5"', 'version = "2.0.0"')
    edit("Cargo.lock", 'name = "rustdesk"\nversion = "1.5.5"', 'name = "rustdesk"\nversion = "2.0.0"')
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
    edit("libs/portable/Cargo.toml", 'version = "1.5.5"', 'version = "2.0.0"')
    edit("Cargo.lock", 'name = "rustdesk-portable-packer"\nversion = "1.5.5"',
         'name = "rustdesk-portable-packer"\nversion = "2.0.0"')

edit("flutter/pubspec.yaml", "version: 1.5.5+73", "version: 2.0.0+20000")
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
home = "flutter/lib/desktop/pages/desktop_home_page.dart"
section(home, "    if (!bind.isCustomClient() &&\n        updateUrl.", "    if (systemError.isNotEmpty)", '''    if (!isCardClosed && updateUrl.startsWith('https://github.com/mahdinosrati/BamdadDesk/releases/tag/')) {
      return buildInstallCard(
          "Status",
          "${translate("new-version-of-{${bind.mainGetAppNameSync()}}-tip")} (${bind.mainGetNewVersion()}).",
          'Download',
          () async { await launchUrl(Uri.parse(updateUrl)); },
          closeButton: true);
    }
''')
mobile = "flutter/lib/mobile/pages/connection_page.dart"
edit(mobile, "if (!bind.isCustomClient() && !isIOS)", "if (!isWeb)")
section(mobile, "final url = 'https://rustdesk.com/download'", "await launchUrl(Uri.parse(url));", "final url = updateUrl;\n              ")
