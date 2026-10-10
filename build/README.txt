Put your app icon here as: icon.ico

It must be a Windows .ico file (256x256 is ideal, multi-size is best).

If you don't have one yet, you can build and run without it — electron-builder
will use a default icon. To add one later:

1. Make or download a square PNG (512x512).
2. Convert it to .ico (e.g. https://icoconvert.com or https://convertio.co/png-ico/).
3. Save it in this folder as icon.ico.
4. Rebuild with: npm run dist

The icon path is already set in package.json under "build" → "win" → "icon".
