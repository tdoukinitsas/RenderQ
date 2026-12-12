/** Worker thread of exrPreview.js: reads EXR files and converts them to pixels away from the app's main thread. */
const fs = require('fs');
const { parentPort } = require('worker_threads');
const { withExr, readLayer, listLayers, pickLayer } = require('./exrDecoder');
const { layerToImage } = require('./exrImage');

// The last layer read, so switching the view of a still (ACES on / off) doesn't decode the file again
let last = null;

function open(file, layerName) {
  const { mtimeMs, size } = fs.statSync(file);
  const key = `${file}|${mtimeMs}|${size}|${layerName || ''}`;
  if (last?.key === key) return last;
  last = null;
  last = withExr(file, (fd, header) => {
    const layers = listLayers(header);
    if (!layers.length) throw new Error('This EXR has no layers a preview can show');
    const layer = pickLayer(layers, layerName);
    return { key, layers, layer, part: header.parts[layer.part], data: readLayer(fd, header, layer) };
  });
  return last;
}

parentPort.on('message', ({ id, op, file, options }) => {
  try {
    if (op === 'layers') {
      const layers = withExr(file, (fd, header) => listLayers(header));
      parentPort.postMessage({ id, result: layers.map(({ id: name, label, kind }) => ({ id: name, label, kind })) });
      return;
    }
    const { layer, layers, part, data } = open(file, options.layer);
    const image = layerToImage(data, part, layer, options);
    const { space } = image;
    parentPort.postMessage({
      id,
      result: {
        ...image,
        space: space && { label: space.label, how: space.how },
        layer: layer.id,
        kind: layer.kind,
        layers: layers.map(({ id: name, label, kind }) => ({ id: name, label, kind })),
      },
    }, [image.data.buffer]);
  } catch (error) {
    last = null;
    const busy = ['EBUSY', 'EPERM', 'EACCES', 'ENOENT'].includes(error.code);
    parentPort.postMessage({ id, error: error.message, retry: !!error.incomplete || busy });
  }
});
