import { computed, ref } from 'vue';

export type PlatformKey = 'windows' | 'macArm' | 'macIntel' | 'linux';

const ALL: PlatformKey[] = ['windows', 'macArm', 'macIntel', 'linux'];
const BY_OS: Record<string, PlatformKey[]> = { windows: ['windows'], mac: ['macArm', 'macIntel'], linux: ['linux'] };

// Sizes in MB are approximate, from the most recent published release.
export const PLATFORMS: Record<PlatformKey, { name: string; requires: string; button: string; size: number }> = {
  windows: { name: 'Windows', requires: 'Windows 10 and 11', button: 'Download installer', size: 207 },
  macArm: { name: 'macOS, Apple Silicon', requires: 'M1 and later, macOS 10.15+', button: 'Download DMG', size: 113 },
  macIntel: { name: 'macOS, Intel', requires: 'Intel Macs, macOS 10.15+', button: 'Download DMG', size: 118 },
  linux: { name: 'Linux', requires: 'Most distributions, 64-bit', button: 'Download AppImage', size: 136 },
};

const detectedOS = ref<string | null>(null);

function detectOS(): string | null {
  const data = (navigator as any).userAgentData;
  const platform = `${data?.platform ?? ''} ${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`.toLowerCase();
  if (/android|iphone|ipad/.test(platform)) return null;
  if (platform.includes('win')) return 'windows';
  if (platform.includes('mac')) return 'mac';
  if (/linux|x11|chrome os/.test(platform)) return 'linux';
  return null;
}

export const useDownloads = () => {
  const { version } = useSite();
  const suggested = computed(() => BY_OS[detectedOS.value ?? ''] ?? ALL);
  const others = computed(() => ALL.filter(k => !suggested.value.includes(k)));

  // The names electron-builder gives the files of a GitHub release
  const base = `https://github.com/tdoukinitsas/RenderQ/releases/download/v${version}`;
  const links: Record<PlatformKey, string> = {
    windows: `${base}/RenderQ-Setup-${version}.exe`,
    macArm: `${base}/RenderQ-${version}-arm64.dmg`,
    macIntel: `${base}/RenderQ-${version}.dmg`,
    linux: `${base}/RenderQ-${version}.AppImage`,
  };
  const formats = [
    { label: 'Debian and Ubuntu (.deb)', href: `${base}/renderq_${version}_amd64.deb` },
    { label: 'Debian and Ubuntu, ARM64 (.deb)', href: `${base}/renderq_${version}_arm64.deb` },
    { label: 'Fedora and RHEL (.rpm)', href: `${base}/renderq-${version}.x86_64.rpm` },
    { label: 'Fedora and RHEL, ARM64 (.rpm)', href: `${base}/renderq-${version}.aarch64.rpm` },
    { label: 'AppImage, ARM64', href: `${base}/RenderQ-${version}-arm64.AppImage` },
    { label: 'macOS, Apple Silicon (.zip)', href: `${base}/RenderQ-${version}-arm64-mac.zip` },
    { label: 'macOS, Intel (.zip)', href: `${base}/RenderQ-${version}-mac.zip` },
  ];

  return { detectedOS, suggested, others, links, formats, detect: () => { detectedOS.value = detectOS(); } };
};
