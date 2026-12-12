import { computed, onUnmounted, ref, watch, type CSSProperties, type Ref } from 'vue';

/** Zooming and panning a picture in a container: fitted to it, or at a fixed scale with the mouse wheel and drag */

const MAX_ZOOM = 16;

export function useZoomPan(container: Ref<HTMLElement | null>, size: () => { width: number; height: number } | null) {
  const zoom = ref<number | null>(null);      // null: fitted; else screen px per picture px
  const pan = ref({ x: 0, y: 0 });            // centre of the picture from the centre of the container
  const panning = ref(false);
  const box = ref({ width: 0, height: 0 });

  const observer = new ResizeObserver(([entry]) => {
    box.value = { width: entry.contentRect.width, height: entry.contentRect.height };
  });
  watch(container, (el, old) => {
    if (old) observer.unobserve(old);
    if (el) observer.observe(el);
  });
  onUnmounted(() => observer.disconnect());

  const fitScale = computed(() => {
    const picture = size();
    if (!picture?.width || !box.value.width) return 1;
    return Math.min(1, box.value.width / picture.width, box.value.height / picture.height);
  });
  const scale = computed(() => zoom.value ?? fitScale.value);
  const percent = computed(() => Math.round(scale.value * 100));

  const style = computed<CSSProperties>(() => {
    const { width, height } = size() ?? { width: 0, height: 0 };
    return {
      width: `${width * scale.value}px`,
      height: `${height * scale.value}px`,
      transform: `translate(-50%, -50%) translate(${pan.value.x}px, ${pan.value.y}px)`,
      imageRendering: scale.value >= 2 ? 'pixelated' : undefined,
    };
  });

  // Keep the container covered
  function clamp(next: { x: number; y: number }, z: number) {
    const { width, height } = size() ?? { width: 0, height: 0 };
    const x = Math.max(0, (width * z - box.value.width) / 2);
    const y = Math.max(0, (height * z - box.value.height) / 2);
    return { x: Math.max(-x, Math.min(x, next.x)), y: Math.max(-y, Math.min(y, next.y)) };
  }

  function fit() {
    zoom.value = null;
    pan.value = { x: 0, y: 0 };
  }

  /** Zoom, keeping the point of the picture under `anchor` (from the container's centre) in place */
  function zoomTo(next: number, anchor = { x: 0, y: 0 }) {
    if (!size()) return;
    const current = scale.value;
    const z = Math.max(fitScale.value, Math.min(MAX_ZOOM, next));
    if (z <= fitScale.value && next < current) { fit(); return; }
    const k = z / current;
    pan.value = clamp({ x: anchor.x - (anchor.x - pan.value.x) * k, y: anchor.y - (anchor.y - pan.value.y) * k }, z);
    zoom.value = z;
  }

  const zoomBy = (factor: number) => zoomTo(scale.value * factor);

  function handleWheel(e: WheelEvent) {
    if (!size() || !container.value) return;
    e.preventDefault();
    const rect = container.value.getBoundingClientRect();
    zoomTo(scale.value * Math.exp(-e.deltaY * 0.0015), {
      x: e.clientX - (rect.left + rect.width / 2),
      y: e.clientY - (rect.top + rect.height / 2),
    });
  }

  function startPan(e: PointerEvent) {
    if (zoom.value === null || e.button !== 0) return;
    e.preventDefault();
    const start = { x: e.clientX - pan.value.x, y: e.clientY - pan.value.y };
    const onMove = (ev: PointerEvent) => {
      panning.value = true;
      pan.value = clamp({ x: ev.clientX - start.x, y: ev.clientY - start.y }, scale.value);
    };
    const onUp = () => {
      panning.value = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  // A picture of another size starts fitted; frames of the same size keep the zoom
  watch(() => { const s = size(); return s && `${s.width}x${s.height}`; }, (now) => { if (now) fit(); });

  return { zoom, percent, panning, style, fit, zoomTo, zoomBy, handleWheel, startPan };
}
