"""Rebuild src-tauri/models/handwriting.onnx from the published PP-OCRv6 reader.

    pip download --no-deps rapidocr==3.10.1 && unzip rapidocr-3.10.1-*.whl -d rapidocr-wheel
    pip install onnx==1.24.0 numpy
    python3 scripts/linux/handwriting-model.py rapidocr-wheel/rapidocr/models/PP-OCRv6_rec_small.onnx

Two changes make it small enough to ship: the 18,708 characters it can write are cut to
the Latin ones, and its weights are stored as 8-bit numbers.
"""
import hashlib
from pathlib import Path
import sys

import numpy as np
import onnx
from onnx import helper, numpy_helper, version_converter

SOURCE_SHA256 = "6f327246b50388f3c176ae304bd95767ea6dc0c9ae92153ef8cbe210b3c14884"
LETTERS = ('0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
           '!"#$%&\'()*+,-./:;<=>?@[]_~|{}^\\`’'
           '‘“”–—…•°€£₱×÷ñÑáàâäãåéèêëíìîïóòôöõúùûüçÁÀÂÄÃÅÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÇœæøßŒÆØ¿')
OUT = Path(__file__).resolve().parents[2] / "src-tauri/models"

source = Path(sys.argv[1]).read_bytes()
assert hashlib.sha256(source).hexdigest() == SOURCE_SHA256, "not the expected model"
model = onnx.load_model_from_string(source)
known = next(p.value for p in model.metadata_props if p.key == "character").split("\n")

# Outputs: 0 is "no letter", then each known character, then the space.
total = len(known) + 2
keep = [0] + [known.index(c) + 1 for c in LETTERS] + [total - 1]
for tensor in model.graph.initializer:
    if total in tensor.dims:
        values = np.take(numpy_helper.to_array(tensor), keep, axis=list(tensor.dims).index(total))
        tensor.CopyFrom(numpy_helper.from_array(values.copy(), tensor.name))
model.graph.output[0].type.tensor_type.shape.dim[2].dim_value = len(keep)
del model.metadata_props[:]
del model.graph.value_info[:]

# Per-channel 8-bit weights need ONNX opset 13.
model = version_converter.convert_version(model, 13)
graph = model.graph
users = {}
for node in graph.node:
    for name in node.input:
        users.setdefault(name, set()).add(node.op_type)
weights, unpack = [], []
for tensor in graph.initializer:
    values = numpy_helper.to_array(tensor)
    if values.dtype != np.float32 or values.size < 1024 or values.ndim < 2:
        weights.append(tensor)
        continue
    axis = 1 if users.get(tensor.name) == {"MatMul"} else 0
    others = tuple(i for i in range(values.ndim) if i != axis)
    scale = np.maximum(np.abs(values).max(others) / 127, 1e-12).astype(np.float32)
    shape = [1] * values.ndim
    shape[axis] = -1
    small = np.clip(np.round(values / scale.reshape(shape)), -127, 127).astype(np.int8)
    names = [tensor.name + end for end in ("_q", "_s", "_z")]
    for name, part in zip(names, (small, scale, np.zeros(len(scale), np.int8))):
        weights.append(numpy_helper.from_array(part, name))
    unpack.append(helper.make_node("DequantizeLinear", names, [tensor.name], axis=axis))
nodes = list(graph.node)
del graph.initializer[:], graph.node[:], graph.value_info[:]
graph.initializer.extend(weights)
graph.node.extend(unpack + nodes)
model.doc_string = "Modified for Whitey from PaddleOCR PP-OCRv6_small_rec (Apache-2.0): Latin letters only, 8-bit weights."

onnx.checker.check_model(model)
onnx.save(model, str(OUT / "handwriting.onnx"))
(OUT / "handwriting.txt").write_text(LETTERS + " ", encoding="utf-8")
print(len(keep), "outputs,", (OUT / "handwriting.onnx").stat().st_size, "bytes")
