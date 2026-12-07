#!/bin/bash
# Carter Studio for macOS, without installing Node.js yourself:
#   curl -fsSL https://cozyclay.org/install.sh | bash
# It puts a portable Node.js and a launcher in ~/Library/Application Support/Carter Studio (no admin password), creates
# ~/Applications/CarterStudio.app to double-click from then on, and starts Carter Studio. Nothing else on the Mac is changed.
# Remove it with: rm -rf ~/Applications/CarterStudio.app ~/Library/Application\ Support/Carter\ Studio
set -euo pipefail

NODE_VERSION="v26.13.1"
ROOT="${COZYCLAY_HOME:-$HOME/Library/Application Support/Carter Studio}"
APP="${COZYCLAY_APP:-$HOME/Applications/CarterStudio.app}"

[ "$(uname -s)" = "Darwin" ] || { echo "This installer is for macOS. On other systems: npx cozyclay"; exit 1; }
case "$(uname -m)" in
	arm64) ARCH="arm64" ;;
	x86_64) ARCH="x64" ;;
	*) echo "Unsupported Mac: $(uname -m)"; exit 1 ;;
esac

NAME="node-$NODE_VERSION-darwin-$ARCH"
mkdir -p "$ROOT"
if [ ! -x "$ROOT/node/bin/node" ] || [ "$("$ROOT/node/bin/node" --version 2>/dev/null)" != "$NODE_VERSION" ]; then
	echo "Downloading what Carter Studio needs (about 50 MB)..."
	TMP="$(mktemp -d)"
	trap 'rm -rf "$TMP"' EXIT
	curl -fL --progress-bar "https://nodejs.org/dist/$NODE_VERSION/$NAME.tar.gz" -o "$TMP/$NAME.tar.gz"
	WANT="$(curl -fsSL "https://nodejs.org/dist/$NODE_VERSION/SHASUMS256.txt" | awk -v f="$NAME.tar.gz" '$2 == f { print $1 }')"
	HAVE="$(shasum -a 256 "$TMP/$NAME.tar.gz" | awk '{ print $1 }')"
	[ -n "$WANT" ] && [ "$WANT" = "$HAVE" ] || { echo "The download did not match its checksum. Nothing was installed."; exit 1; }
	tar -xzf "$TMP/$NAME.tar.gz" -C "$TMP"
	rm -rf "$ROOT/node"
	mv "$TMP/$NAME" "$ROOT/node"
fi

cat > "$ROOT/CarterStudio.command" << 'LAUNCH'
#!/bin/bash
# Starts the newest Carter Studio with the Node.js next to this file. Extra arguments go to cozyclay.
cd "$(dirname "$0")"
export PATH="$PWD/node/bin:$PATH"
printf '\n  Starting Carter Studio. The Studio opens in your browser.\n  Keep this window open while you work. Close it to stop Carter Studio.\n  The first start downloads Carter Studio and can take a few minutes.\n\n'
npx --yes cozyclay@latest --via installer "$@" || { printf '\n  Carter Studio stopped with an error. Check your internet connection and start it again.\n'; read -r -p "  Press Return to close. "; }
LAUNCH
chmod +x "$ROOT/CarterStudio.command"

# The app is made here, on this Mac, so macOS opens it with a double-click.
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cat > "$APP/Contents/MacOS/CarterStudio" << APPRUN
#!/bin/bash
exec /usr/bin/open -a Terminal "$ROOT/CarterStudio.command"
APPRUN
chmod +x "$APP/Contents/MacOS/CarterStudio"
cat > "$APP/Contents/Info.plist" << 'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
	<key>CFBundleName</key><string>Carter Studio</string>
	<key>CFBundleIdentifier</key><string>org.cozyclay.launcher</string>
	<key>CFBundleExecutable</key><string>Carter Studio</string>
	<key>CFBundleIconFile</key><string>Carter Studio</string>
	<key>CFBundlePackageType</key><string>APPL</string>
	<key>CFBundleShortVersionString</key><string>1.0</string>
</dict></plist>
PLIST
# The icon is a nicety: without it the app still works.
ICON="$(mktemp -d)"
if curl -fsSL "https://cozyclay.org/icons/icon-512.png" -o "$ICON/icon.png" 2>/dev/null; then
	sips -s format icns "$ICON/icon.png" --out "$APP/Contents/Resources/CarterStudio.icns" > /dev/null 2>&1 || true
fi
rm -rf "$ICON"
touch "$APP"

echo
echo "Carter Studio is installed. Next time, open Carter Studio from your Applications folder (in your home folder) or Spotlight."
[ -n "${COZYCLAY_NO_LAUNCH:-}" ] || exec "$ROOT/CarterStudio.command"
