"""Bake the ACES 2.0 SDR view of the previews (electron/exr/aces2-sdr-srgb.lut).

    <python with PyOpenColorIO 2.5+ and numpy> scripts/aces/bake_lut.py

Blender 5.3 has both modules: run it with <blender>/5.3/python/bin/python.exe.

The file is a deflated SIZE^3 table of 3 x uint16 (little endian), red changing fastest. Its input is ACEScct
(AP1 primaries) between scene-linear 0 and 1.0 in ACEScct, its output what an sRGB display shows with the view
"ACES 2.0 - SDR 100 nits (Rec.709)" of the official studio config. electron/exr/exrImage.js reads it.
"""
import os
import sys
import zlib

import numpy as np
import PyOpenColorIO as ocio

CONFIG = 'studio-config-v4.0.0_aces-v2.0_ocio-v2.5'
SIZE = int(sys.argv[1]) if len(sys.argv) > 1 else 49
LOW = 0.0729055341958355   # ACEScct of 0
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'electron', 'exr', 'aces2-sdr-srgb.lut')

config = ocio.Config.CreateFromBuiltinConfig(CONFIG)
view = config.getProcessor('ACEScct', 'sRGB - Display', 'ACES 2.0 - SDR 100 nits (Rec.709)',
                           ocio.TRANSFORM_DIR_FORWARD).getDefaultCPUProcessor()

axis = np.linspace(LOW, 1.0, SIZE, dtype=np.float32)
b, g, r = np.meshgrid(axis, axis, axis, indexing='ij')
rgb = np.ascontiguousarray(np.stack([r, g, b], -1).reshape(-1, 3))
view.applyRGB(rgb)
table = np.round(np.clip(rgb, 0, 1) * 65535).astype('<u2')
with open(OUT, 'wb') as f:
    f.write(zlib.compress(table.tobytes(), 9))
print(f'{SIZE}^3 written to {os.path.normpath(OUT)}: {os.path.getsize(OUT)} bytes')
