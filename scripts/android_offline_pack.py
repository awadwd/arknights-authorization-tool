#!/usr/bin/env python3
"""Helpers for the Android offline packaging fallback used by release.yml.

Subcommands:
  extract-sdk <sdk.zip> <dest_dir>
      Extract DCloud Android offline SDK zip. Handles GBK-encoded filenames
      from archives created on Chinese Windows without the UTF-8 flag.

  prepare <sdk_root> <resources_dir> <workspace> <build_root> <env_file>
      Copy the SDK's HBuilder-Integrate-AS template into build_root, inject
      app resources / appid / appkey / permissions / version / signing config,
      and write a small shell env file describing the Gradle project.
"""

import html
import os
import re
import shutil
import sys
import zipfile
from pathlib import Path

APPID_DEFAULT = "__UNI__0E47E24"
PACKAGE_DEFAULT = "com.ArknightsAuthorizationSeries"


def die(msg):
    print("ERROR: " + msg, file=sys.stderr)
    raise SystemExit(1)


def safe_rel(name):
    name = name.replace("\\", "/")
    parts = []
    for part in name.split("/"):
        if part in ("", "."):
            continue
        if part == "..":
            return None
        parts.append(part)
    return Path(*parts) if parts else None


def decode_zip_name(info):
    name = info.filename
    if info.flag_bits & 0x800:
        return name
    try:
        return name.encode("cp437").decode("gbk")
    except Exception:
        try:
            return name.encode("cp437").decode("utf-8")
        except Exception:
            return name


def cmd_extract_sdk(zip_path, dest_dir):
    zpath = Path(zip_path)
    dest = Path(dest_dir)
    if not zpath.is_file():
        die("sdk zip not found: %s" % zpath)
    dest.mkdir(parents=True, exist_ok=True)
    count = 0
    with zipfile.ZipFile(zpath) as zf:
        for info in zf.infolist():
            if info.is_dir():
                continue
            raw_name = decode_zip_name(info)
            rel = safe_rel(raw_name)
            if rel is None:
                continue
            # Skip macOS AppleDouble resource forks bundled in the official zip
            # (".DS_Store", "__MACOSX/...", "._*"): they mirror the tree with
            # stub files and would otherwise shadow the real template directory.
            if "__MACOSX" in rel.parts or rel.name == ".DS_Store" or rel.name.startswith("._"):
                continue
            out = dest / rel
            out.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(info) as src, open(out, "wb") as dst:
                shutil.copyfileobj(src, dst)
            count += 1
    print("extracted %d files -> %s" % (count, dest))
    integrate = find_dir_named(dest, "HBuilder-Integrate-AS", marker="settings.gradle")
    if not integrate:
        die("HBuilder-Integrate-AS not found in SDK zip")
    print("HBuilder-Integrate-AS: %s" % integrate)
    libs = list(dest.rglob("*.aar"))
    print("aar files in SDK: %d" % len(libs))
    if not libs:
        die("no .aar found in SDK zip, archive looks incomplete")


def find_dir_named(root, target, marker=""):
    target_l = target.lower()
    found = []
    for dirpath, dirnames, _ in os.walk(root):
        if "__MACOSX" in Path(dirpath).parts:
            dirnames[:] = []
            continue
        dirnames[:] = [d for d in dirnames if d != "__MACOSX"]
        for d in dirnames:
            if d.lower() == target_l:
                p = Path(dirpath) / d
                if not marker or (p / marker).is_file():
                    found.append(p)
    if marker:
        return found[0] if found else None
    return found[0] if found else None


def read_app_manifest(ws):
    text = (ws / "manifest.json").read_text(encoding="utf-8")

    def grab(pattern, default=""):
        m = re.search(pattern, text)
        return m.group(1).strip() if m else default

    appid = grab(r'"appid"\s*:\s*"([^"]+)"', APPID_DEFAULT)
    name = grab(r'"name"\s*:\s*"([^"]+)"', "Arknights Passport")
    version = grab(r'"versionName"\s*:\s*"([^"]+)"', "1.0.0")
    code = grab(r'"versionCode"\s*:\s*(\d+)', "1")
    package = grab(r'"packagename"\s*:\s*"([^"]+)"', PACKAGE_DEFAULT)
    scheme = grab(r'"schemes"\s*:\s*"([^",]+)"', "akpassport")
    perms = re.findall(r"android\.permission\.[A-Z0-9_]+", text)
    feats = re.findall(r"android\.hardware\.[a-z0-9_.]+", text)
    return {
        "appid": appid,
        "name": name,
        "version": version,
        "code": code,
        "package": package,
        "scheme": scheme,
        "perms": sorted(set(perms)),
        "features": sorted(set(feats)),
    }



def drop_cn_mirrors(gradle_file):
    """Official template pins maven.aliyun.com first; its 502s fail Gradle
    outright (it does not fall through to google()/mavenCentral() on 5xx).
    Drop the mirrors so dependencies resolve from Google Maven + Maven Central."""
    if not gradle_file.is_file():
        return
    s = gradle_file.read_text(encoding="utf-8")
    s = re.sub(
        r"^[ \t]*maven\s*\{\s*url\s*['\"]https://maven\.aliyun\.com/[^'\"]*['\"]\s*\}[ \t]*\r?\n?",
        "",
        s,
        flags=re.M,
    )
    if "mavenCentral()" not in s:
        s = s.replace("google()", "google()\n        mavenCentral()")
    gradle_file.write_text(s, encoding="utf-8")
    print("rewrote repositories in %s" % gradle_file)

def find_module(project_root):
    settings = project_root / "settings.gradle"
    candidates = []
    if settings.is_file():
        text = settings.read_text(encoding="utf-8", errors="ignore")
        for inc in re.findall(r"""include\s+['"]([^'"]+)['"]""", text):
            rel = inc.lstrip(":").replace(":", "/")
            d = project_root / rel
            if (d / "src/main/AndroidManifest.xml").is_file():
                candidates.append(d)
    if not candidates:
        for manifest in project_root.rglob("AndroidManifest.xml"):
            if manifest.parent.name == "main" and manifest.parent.parent.name == "src":
                candidates.append(manifest.parent.parent.parent)
    if not candidates:
        die("no Android module with src/main/AndroidManifest.xml in template")
    for d in candidates:
        if d.name.lower() == "simpledemo":
            return d
    return candidates[0]


def patch_manifest(manifest_path, meta, appkey):
    s = manifest_path.read_text(encoding="utf-8")

    # 1) dcloud_appkey meta-data (replace value, or insert if missing)
    tag_re = re.compile(r"<meta-data\b[^>]*android:name=\"dcloud_appkey\"[^>]*?/?>", re.S)
    m = tag_re.search(s)
    if m:
        tag = m.group(0)
        if re.search(r'android:value="[^"]*"', tag):
            new_tag = re.sub(r'android:value="[^"]*"', 'android:value="%s"' % appkey, tag)
        else:
            new_tag = re.sub(r"\s*/?>$", ' android:value="%s" />' % appkey, tag)
        s = s[: m.start()] + new_tag + s[m.end():]
    else:
        inject = '        <meta-data\n            android:name="dcloud_appkey"\n            android:value="%s" />\n' % appkey
        if "</application>" not in s:
            die("AndroidManifest.xml has no </application>")
        s = s.replace("</application>", inject + "    </application>", 1)

    # 2) permissions / features declared in uni-app manifest.json
    missing_perms = [p for p in meta["perms"] if p not in s]
    if missing_perms:
        lines = "".join(
            '    <uses-permission android:name="%s" />\n' % p for p in missing_perms
        )
        s, n = re.subn(r"(<application\b)", lines + r"\1", s, count=1)
        if n == 0:
            die("AndroidManifest.xml has no <application> tag")
    missing_feats = [p for p in meta["features"] if p not in s]
    if missing_feats:
        lines = "".join(
            '    <uses-feature android:name="%s" />\n' % p for p in missing_feats
        )
        s = re.sub(r"(<application\b)", lines + r"\1", s, count=1)

    # 3) custom URL scheme for PandoraEntryActivity
    if meta["scheme"]:
        s = re.sub(
            r'android:scheme="[^"]*"',
            'android:scheme="%s"' % meta["scheme"],
            s,
        )

    manifest_path.write_text(s, encoding="utf-8")


def patch_strings(res_values, app_name):
    strings = res_values / "strings.xml"
    esc = html.escape(app_name, quote=False)
    if strings.is_file():
        s = strings.read_text(encoding="utf-8")
        s2, n = re.subn(
            r'(<string name="app_name"[^>]*>).*?(</string>)',
            lambda m: m.group(1) + esc + m.group(2),
            s,
            flags=re.S,
        )
        if n == 0:
            if "</resources>" in s:
                s2 = s.replace(
                    "</resources>", "    <string name=\"app_name\">%s</string>\n</resources>" % esc
                )
            else:
                s2 = s
        strings.write_text(s2, encoding="utf-8")
    else:
        res_values.mkdir(parents=True, exist_ok=True)
        strings.write_text(
            '<?xml version="1.0" encoding="utf-8"?>\n'
            "<resources>\n"
            '    <string name="app_name">%s</string>\n'
            "</resources>\n" % esc,
            encoding="utf-8",
        )


def patch_control(data_dir, meta):
    ctrl = data_dir / "dcloud_control.xml"
    if ctrl.is_file():
        c = ctrl.read_text(encoding="utf-8")
        if re.search(r'appid="[^"]*"', c):
            c = re.sub(r'appid="[^"]*"', 'appid="%s"' % meta["appid"], c)
        else:
            c = c.replace("<apps>", '<apps>\n    <app appid="%s" appver="%s"/>' % (meta["appid"], meta["version"]), 1)
        if re.search(r'appver="[^"]*"', c):
            c = re.sub(r'appver="[^"]*"', 'appver="%s"' % meta["version"], c)
    else:
        c = (
            "<hbuilder>\n<apps>\n    <app appid=\"%s\" appver=\"%s\"/>\n</apps>\n</hbuilder>\n"
            % (meta["appid"], meta["version"])
        )
    ctrl.parent.mkdir(parents=True, exist_ok=True)
    ctrl.write_text(c, encoding="utf-8")


def replace_icons(res_dir, icons_dir):
    if not icons_dir.is_dir():
        print("WARN: build/app-icons not found, keeping template icons")
        return
    size_by_density = {
        "xxxhdpi": "192x192.png",
        "xxhdpi": "144x144.png",
        "xhdpi": "96x96.png",
        "hdpi": "72x72.png",
        "mdpi": "72x72.png",
        "ldpi": "72x72.png",
    }
    replaced = 0
    for png in res_dir.rglob("*.png"):
        if png.name.lower() != "icon.png":
            continue
        folder = png.parent.name.lower()
        pick = None
        for token, fname in size_by_density.items():
            if token in folder:
                pick = fname
                break
        if pick is None:
            pick = "144x144.png"
        src = icons_dir / pick
        if not src.is_file():
            pick = "96x96.png"
            src = icons_dir / pick
        if src.is_file():
            shutil.copyfile(src, png)
            replaced += 1
    print("replaced icon.png files: %d" % replaced)



def replace_splash(res_dir, ws):
    """Offline template ships its own res/drawable/splash.png (HBuilder default
    logo). Cloud packaging renders the manifest splashscreen into the APK, but
    offline builds must copy the project's static/splash/* into density dirs."""
    splash_dir = ws / "static" / "splash"
    if not splash_dir.is_dir():
        print("WARN: static/splash not found, keeping template splash")
        return
    densities = [("hdpi", "hdpi.png"), ("xhdpi", "xhdpi.png"), ("xxhdpi", "xxhdpi.png")]
    copied = 0
    for dens, fname in densities:
        src = splash_dir / fname
        if not src.is_file():
            continue
        dst_dir = res_dir / ("drawable-" + dens)
        dst_dir.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dst_dir / "splash.png")
        copied += 1
    if copied == 0:
        print("WARN: static/splash has no density png, keeping template splash")
        return
    # Remove the default-density template image so it can never win over ours.
    default_splash = res_dir / "drawable" / "splash.png"
    if default_splash.is_file():
        default_splash.unlink()
    print("replaced splash.png files: %d" % copied)

def append_gradle_config(gradle_path, meta):
    extra = """

// ---- injected by scripts/android_offline_pack.py ----
android {
    defaultConfig {
        applicationId "%(package)s"
        versionCode %(code)s
        versionName "%(version)s"
        minSdk 21
        ndk {
            abiFilters "armeabi-v7a", "arm64-v8a"
        }
    }
    signingConfigs {
        akRelease {
            keyAlias System.getenv("AK_KEY_ALIAS")
            keyPassword System.getenv("AK_KEY_PASS")
            storeFile file(System.getenv("AK_KEYSTORE"))
            storePassword System.getenv("AK_STORE_PASS")
            v1SigningEnabled true
            v2SigningEnabled true
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.akRelease
        }
        release {
            signingConfig signingConfigs.akRelease
            minifyEnabled false
        }
    }
}
"""
    values = dict(meta)
    s = gradle_path.read_text(encoding="utf-8")
    s = s.rstrip() + "\n" + (extra % values)
    gradle_path.write_text(s, encoding="utf-8")


def cmd_prepare(sdk_root, resources_dir, workspace, build_root, env_file):
    sdk_root = Path(sdk_root)
    resources_dir = Path(resources_dir)
    ws = Path(workspace)
    build_root = Path(build_root)

    if not (resources_dir / "app-config.js").is_file():
        die("resources dir does not contain app-config.js: %s" % resources_dir)
    if not (resources_dir / "app-service.js").is_file():
        print("WARN: resources dir has no app-service.js: %s" % resources_dir)

    meta = read_app_manifest(ws)
    env_appkey = os.environ.get("AK_OFFLINE_APPKEY", "").strip()
    if not env_appkey:
        die("AK_OFFLINE_APPKEY is empty")
    meta["version"] = os.environ.get("AK_VERSION", meta["version"]).strip() or meta["version"]
    meta["code"] = os.environ.get("AK_VERSION_CODE", meta["code"]).strip() or meta["code"]
    if not meta["code"].isdigit():
        die("versionCode is not numeric: %s" % meta["code"])
    meta["package"] = os.environ.get("AK_PACKAGE", meta["package"]).strip() or meta["package"]
    meta["appid"] = os.environ.get("AK_APPID", meta["appid"]).strip() or meta["appid"]

    template = find_dir_named(sdk_root, "HBuilder-Integrate-AS", marker="settings.gradle")
    if not template:
        die("HBuilder-Integrate-AS not found under %s" % sdk_root)

    project_root = build_root / "HBuilder-Integrate-AS"
    if project_root.exists():
        shutil.rmtree(project_root)
    project_root.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(template, project_root)
    drop_cn_mirrors(project_root / "build.gradle")

    android_home = os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT") or ""
    if android_home:
        (project_root / "local.properties").write_text("sdk.dir=%s\n" % android_home, encoding="utf-8")

    module = find_module(project_root)
    main = module / "src" / "main"
    print("module: %s" % module)

    # 补齐 plus.runtime.install 安装 APK 必需的模块：HBuilder-Integrate-AS 模板的 libs 里
    # 没有 install-apk-release.aar（SDK/libs 下才有，HBuilder-HelloUniApp 带）。缺了它，
    # SDK 里 io.dcloud.p.s 的 APK 分支在 Class.forName("io.dcloud.feature.pack.FileUtils")
    # 处拿到 null，直接走失败分支且错误信息为空，plus.runtime.install 永远回调失败
    # （前端只看到「安装器调用失败」，跟权限、路径形态都无关）。
    try:
        import_dst = module / "libs" / "install-apk-release.aar"
        if not import_dst.is_file():
            found = [x for x in sdk_root.rglob("install-apk-release.aar")
                     if "__MACOSX" not in x.parts and not x.name.startswith("._")]
            if not found:
                die("install-apk-release.aar not found under SDK: %s" % sdk_root)
            import_dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(found[0], import_dst)
            print("added install-apk-release.aar -> %s (from %s)" % (import_dst, found[0]))
        else:
            print("install-apk-release.aar already in libs")
    except Exception as e:
        die("failed to add install-apk-release.aar: %s" % e)

    # 1) app resources -> assets/apps/<appid>/www
    apps_dir = main / "assets" / "apps"
    if apps_dir.exists():
        shutil.rmtree(apps_dir)
    www_dir = apps_dir / meta["appid"] / "www"
    shutil.copytree(resources_dir, www_dir, dirs_exist_ok=True)
    print("resources -> %s" % www_dir)

    # 2) if template has no assets/data, copy SDK/assets/data
    data_dir = main / "assets" / "data"
    if not (data_dir / "dcloud_properties.xml").is_file():
        for p in sdk_root.rglob("dcloud_properties.xml"):
            if p.parent.name == "data":
                shutil.copytree(p.parent, data_dir, dirs_exist_ok=True)
                print("copied SDK assets/data from %s" % p.parent)
                break
    patch_control(data_dir, meta)

    # 3) manifest / strings / icons / gradle
    manifest = main / "AndroidManifest.xml"
    if not manifest.is_file():
        die("AndroidManifest.xml missing in module: %s" % manifest)
    patch_manifest(manifest, meta, env_appkey)
    patch_strings(main / "res" / "values", meta["name"])
    replace_icons(main / "res", ws / "build" / "app-icons")
    replace_splash(main / "res", ws)
    gradle = module / "build.gradle"
    if not gradle.is_file():
        gradle = module / "build.gradle.kts"
    if not gradle.is_file():
        die("module build.gradle not found: %s" % module)
    if gradle.name.endswith(".kts"):
        die("Kotlin DSL template is not supported: %s" % gradle)
    append_gradle_config(gradle, meta)

    # 4) gradle.properties: make sure AndroidX flags are on
    gp = project_root / "gradle.properties"
    props = gp.read_text(encoding="utf-8") if gp.is_file() else ""
    for line in ("android.useAndroidX=true", "android.enableJetifier=true"):
        if line.split("=")[0] not in props:
            props = props.rstrip() + "\n" + line + "\n"
    gp.write_text(props, encoding="utf-8")

    task = ":%s:assembleRelease" % module.name
    key_alias = os.environ.get("AK_KEY_ALIAS") or "1"
    keystore = os.environ.get("AK_KEYSTORE", "")
    lines = [
        "BUILD_PROJECT=%s" % project_root,
        "MODULE=%s" % module.name,
        "GRADLE_TASK=%s" % task,
        "AK_KEYSTORE=%s" % keystore,
        "AK_KEY_ALIAS=%s" % key_alias,
        "APPID=%s" % meta["appid"],
        "VERSION_NAME=%s" % meta["version"],
        "VERSION_CODE=%s" % meta["code"],
    ]
    Path(env_file).write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("prepared: project=%s module=%s appid=%s version=%s(%s) package=%s" % (
        project_root, module.name, meta["appid"], meta["version"], meta["code"], meta["package"]
    ))


def main(argv):
    if len(argv) < 2:
        die("usage: android_offline_pack.py <extract-sdk|prepare> ...")
    cmd = argv[1]
    if cmd == "extract-sdk" and len(argv) == 4:
        cmd_extract_sdk(argv[2], argv[3])
    elif cmd == "prepare" and len(argv) == 7:
        cmd_prepare(argv[2], argv[3], argv[4], argv[5], argv[6])
    else:
        die("invalid arguments: %s" % " ".join(argv))


if __name__ == "__main__":
    main(sys.argv)
