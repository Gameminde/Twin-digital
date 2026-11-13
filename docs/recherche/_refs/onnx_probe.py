import sys
sys.stdout.reconfigure(encoding="utf-8")
try:
    import onnx
    print("onnx pkg:", onnx.__version__)
except Exception as e:
    print("no onnx pkg:", e)
