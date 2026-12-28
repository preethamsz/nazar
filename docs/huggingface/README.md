---
license: cc-by-nc-sa-4.0
pipeline_tag: object-detection
library_name: onnx
language:
  - en
tags:
  - rf-detr
  - onnx
  - webgpu
  - india
  - auto-rickshaw
  - traffic
  - dashcam
---

# Nazar: an object detector for Indian roads

RF-DETR Nano, taught to see Indian traffic from inside a car. It knows eight kinds of things: auto (auto-rickshaw), bike, car, bus, truck, cycle, person and animal. A bike and its riders are one box.

The code, the training notebooks and the full story are on [GitHub](https://github.com/preethamsz/nazar).

## Files

| File | Size | For |
|---|---|---|
| `graphics.onnx` | 54 MB | Graphics chips, with 16-bit numbers. In a browser this is WebGPU, and the chip needs `shader-f16`. |
| `processor.onnx` | 34 MB | Processors, with 8-bit numbers |

## How good is it?

The exam is one hour of traffic in Hyderabad: 1,191 photos from a day that it never learned from. An answer counts if the name is right, the AI is at least 50% sure, and the box overlaps the real one by at least half (IoU 0.5).

| Found, with the right name | On the road | RF-DETR Nano before | Nazar |
|---|---|---|---|
| Autos | 727 | 0 | **300** |
| Autos that are close | 269 | 0 | **188** |
| All vehicles | 10,121 | 3,689 | **5,496** |
| All vehicles that are close | 3,478 | 2,323 | **2,855** |
| When it names a vehicle, it's right | | 85% | **93%** |

Close means that the box is at least a tenth as tall as the photo. Boxes smaller than a thirtieth don't count.

## Use it

```python
import cv2
import numpy as np
import onnxruntime

NAMES = ["auto", "bike", "car", "bus", "truck", "cycle", "person", "animal"]
session = onnxruntime.InferenceSession("processor.onnx")

photo = cv2.imread("road.jpg")
height, width = photo.shape[:2]
picture = (cv2.cvtColor(photo, cv2.COLOR_BGR2RGB).astype(np.float32) / 255 - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
picture = cv2.resize(picture.astype(np.float32), (384, 384), interpolation=cv2.INTER_LINEAR).transpose(2, 0, 1)[None]

boxes, sure = session.run(["dets", "labels"], {"input": picture})
sure = 1 / (1 + np.exp(-sure[0][:, :len(NAMES)]))
for box, name in zip(*np.where(sure > 0.5)):
    x, y, w, h = boxes[0][box] * [width, height, width, height]      # the middle, the width and the height
    print(NAMES[name], f"{sure[box, name]:.0%}", [round(v) for v in (x - w / 2, y - h / 2, x + w / 2, y + h / 2)])
```

## How it learned

It started from RF-DETR Nano and learned from 39,680 photos, 12 rounds, about four hours on two T4 graphics cards. The photos are from the [India Driving Dataset](https://idd.insaan.iiit.ac.in) by IIIT Hyderabad, in the [copy by Mridankan Mandal](https://www.kaggle.com/datasets/redzapdos123/indian-driving-dataset-detections-yolov11). They were taken from a car in Hyderabad and Bengaluru.

That copy mixes its photos by chance, so photos taken a moment apart can land in the lessons and in the test. For Nazar they are split by day, and one whole day became the exam.

## Limits

- It misses most of what is small and far away, because every picture is shrunk to 384 by 384 dots.
- Another camera is harder. On ten pictures of a different video it got 64 of 90 vehicles right, but only 1 of 16 autos. Most of those were half hidden or tiny.
- Cycles and animals were rare in the exam (19 and 32), so it's not known how good it is with them.
- It's a learning project. Please don't use it to drive, or to watch people.

## Licence

CC BY-NC-SA 4.0, the same as the photos: give credit, don't sell it, and share what you make from it in the same way. RF-DETR is by Roboflow (Apache 2.0).
