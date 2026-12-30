'''Transcribe a validated in-memory screenshot. Keep low confidence tokens for review.'''
import json
import sys

from rapidocr_onnxruntime import RapidOCR

result, _ = RapidOCR()(sys.stdin.buffer.read())
cells = []
for box, text, _ in result or []:
    ys = [point[1] for point in box]
    cells.append(((max(ys) + min(ys)) / 2, min(point[0] for point in box),
                  max(ys) - min(ys), text.strip()))

lines = []
for center, x, height, text in sorted(cells):
    if not lines or abs(lines[-1][0] - center) > 0.5 * min(height, lines[-1][1]):
        lines.append((center, height, []))
    lines[-1][2].append((x, text))
transcript = '\n'.join('\t'.join(value for _, value in sorted(line)) for _, _, line in lines)
print(json.dumps({'text': transcript}, ensure_ascii=True))
