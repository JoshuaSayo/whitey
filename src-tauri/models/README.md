# Handwriting reader (Linux)

`handwriting.onnx` lets Find and Make it text read pen writing on Linux, inside the app and offline. Windows and Android use their own readers and don't include this file.

- **Origin:** the PP-OCRv6 small text recognition model from [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR), in the ONNX form published in the [rapidocr 3.10.1](https://pypi.org/project/rapidocr/3.10.1/) package. The weights are copyright Baidu and/or the PaddleOCR rights holders.
- **License:** Apache License 2.0, in [LICENSE](LICENSE). The rest of Whitey is MIT.
- **Changed for Whitey:** the output keeps only Latin letters, digits and common punctuation (168 of 18,710 classes), and the weights are stored as 8-bit numbers. That takes it from 21 MB to 3.2 MB. `scripts/linux/handwriting-model.py` repeats the conversion and checks the original's SHA-256.
- `handwriting.txt` lists the letter for each output. `sample.json` holds test lines traced from the open fonts Caveat, Kalam, Homemade Apple and Patrick Hand.
