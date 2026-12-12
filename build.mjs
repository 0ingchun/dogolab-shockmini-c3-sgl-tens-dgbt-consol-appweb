import {copyFile, mkdir, readdir, lstat} from 'node:fs/promises';
import {fileURLToPath, pathToFileURL} from 'node:url';
import path from 'node:path';

export const root = path.dirname(fileURLToPath(import.meta.url));
export const assets = Object.freeze([
  'index.html', 'help.html', 'style.css', 'app.mjs', 'model.mjs', 'serial.mjs', 'save.mjs',
  'boost-presets.mjs', 'sliders.mjs', 'config-file.mjs', 'release.mjs', 'firmware-package.mjs',
  'raw-firmware.mjs', 'firmware-picker.mjs',
  'upgrade-backup.mjs',
  'full-backup.mjs','backup.html','backup-page.mjs',
  'usb-recovery.mjs',
  'imu.html','imu-page.mjs','imu-model.mjs',
  'usb-update.html', 'usb-update-page.mjs', 'usb-updater.mjs',
  'usb-install.html', 'usb-install-page.mjs', 'factory-package.mjs', 'factory-installer.mjs',
  'ble-update.html', 'ble-update-page.mjs', 'ble-ota.mjs',
  'vendor/esptool-js-0.7.1.js', 'vendor/LICENSE-esptool-js', 'vendor/README.md',
]);

// Never delete user files or accidentally publish local keys/logs.
async function inspect(directory, prefix = '') {
  const stat = await lstat(directory).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (!stat) return;
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw Error(`Not a plain directory: ${directory}`);
  for (const entry of await readdir(directory, {withFileTypes: true})) {
    const relative = prefix + entry.name;
    if (entry.isDirectory() && relative === 'vendor') await inspect(path.join(directory, entry.name), 'vendor/');
    else if (!entry.isFile() || !assets.includes(relative)) throw Error(`Unexpected publish file: ${relative}; move it out of dist before building.`);
  }
}

export async function build() {
  const output = path.join(root, 'dist');
  await inspect(output);
  for (const name of assets) {
    const source = path.join(root, name);
    if (!(await lstat(source)).isFile()) throw Error(`Not a regular asset: ${name}`);
    await mkdir(path.dirname(path.join(output, name)), {recursive: true});
    await copyFile(source, path.join(output, name));
  }
  console.log(`dogolab-shockmini-c3-sgl-tens-dgbt-consol-appweb: ${assets.length} static files -> ${output}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await build();
