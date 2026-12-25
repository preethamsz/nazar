# Nazar

An AI that learns to see Indian roads. Give it a video filmed from a car or a bike. It shows what is around you, how many metres away it is, and who cuts in.

Everything runs in your browser, so your video never leaves your computer.

![The cockpit. On the left is a road video with a box around every vehicle. On the right is the same moment as a 3D road, with the distance to each vehicle in metres.](docs/cockpit.jpg)

## Why?

The AI models that everybody downloads learned from photos of the whole world, and their list of names has no auto-rickshaw. I tested one on an hour of traffic in Hyderabad. It didn't find a single one of the 727 autos. It missed 622, and called 62 a truck, 33 a car, 8 a bus and 2 a person.

So I taught it.

## Does it work?

The exam is one hour of traffic in Hyderabad: 1,191 photos from a day that the AI never learned from.

| Found, with the right name | On the road | Normal AI | First try | Nazar |
|---|---|---|---|---|
| Autos | 727 | 0 | 92 | **300** |
| Autos that are close | 269 | 0 | 65 | **188** |
| All vehicles | 10,121 | 3,689 | 4,027 | **5,496** |
| All vehicles that are close | 3,478 | 2,323 | 2,418 | **2,855** |
| When it names a vehicle, it's right | | 85% | 91% | **93%** |

Close means that the box is at least a tenth as tall as the photo.

**Photos from the wrong height hardly help.** My first try learned from 41,961 autos, on photos from traffic cameras high above the road. A driver sees an auto from behind and from the side, and on the road it found only 92. The second time I used photos taken from a car. It learned from fewer autos (29,669) and found three times as many.

**The data had a leak.** The copy that I used mixes its photos by chance. Two photos taken a moment apart can then land in the lessons and in the exam, and the score looks better than it is. I split the photos by day instead, and one whole day became the exam.

**The exam is counted twice.** Kaggle counted it after the training. [road.py](src/road.py) counts the saved answers again with its own code, and both give the same numbers.

## How it works

```mermaid
flowchart LR
    V([Road video]) --> L[Look:<br>what is on this picture?]
    L --> F[Follow:<br>is it the same bike as before?]
    F --> M[Measure:<br>how many metres away?]
    M --> D([3D road])
    M --> W([Warning:<br>somebody cuts in])
```

- **Look.** [RF-DETR](https://github.com/roboflow/rf-detr) Nano, a small transformer that finds objects. I taught it eight names: auto, bike, car, bus, truck, cycle, person and animal. This took four hours on two free graphics cards at Kaggle ([notebook](training/3_teach_from_a_car.ipynb)).
- **Follow.** Every vehicle keeps its number, even if the AI misses it for a moment. Something that it only half sees now and then is not believed.
- **Measure.** One camera can't see metres, but cars are all about 1.7 metres wide. How wide they look, and where their wheels touch the road, shows where the horizon is. From that I get the distance of everything else, even if the camera shakes ([drive.py](src/drive.py)).
- **Warn.** If something comes from the side into our way and would touch us in less than three seconds, Nazar warns.

## In the browser

- The AI is packed in two sizes: 54 MB for graphics chips (WebGPU) and 34 MB for processors (WebAssembly).
- Some graphics chips calculate wrong. So the browser first looks at a picture with known answers. If they are wrong, or if the chip gets stuck, the processor takes over.
- On my laptop (Intel Iris Xe, no extra graphics card) one picture takes 0.16 seconds. The AI looks at 6 to 12 pictures for each second of video, and soft curves fill the gaps.
- Following and measuring exist twice, in Python and in JavaScript. A [test](tests/test_browser.py) gives both the same road, and they have to give the same answer.

## Run it

You need Python 3.13 or newer.

```
git clone https://github.com/preethamsz/nazar.git
cd nazar
python -m venv .venv
.venv\Scripts\activate          # on Mac or Linux: source .venv/bin/activate
pip install -r requirements.txt
python src/app.py
```

| To do this | Run |
|---|---|
| Give an AI my ten-picture exam | `python src/exam.py --ai nazar-2` |
| Let an AI drive through a video | `python src/drive.py --ai nazar-2` |
| Pack an AI for the browser | `python src/pack.py --ai nazar-2` |
| Run the tests | `python -m pytest` |

The road video and the AI's own files are not in this repository. The video shows faces and number plates, and the files are too big.

## Limits

- It still misses or misnames 3 of 10 close autos, and most of the far ones. The AI shrinks every picture to 384 by 384 dots, so small things disappear.
- Another camera is harder. I marked ten pictures of a different video by hand. There it got 64 of 90 vehicles right (the normal AI got 56), but only 1 of 16 autos. Most of those autos were half hidden or tiny.
- The metres are estimates. On a made-up road with known distances they are within 7%. I haven't measured them on a real road.
- It's a learning project. Please don't drive with it.

## Thanks and licences

- The photos are from the [India Driving Dataset](https://idd.insaan.iiit.ac.in) by IIIT Hyderabad, in the [copy by Mridankan Mandal](https://www.kaggle.com/datasets/redzapdos123/indian-driving-dataset-detections-yolov11) (CC BY-NC-SA 4.0). So the taught AI is for learning and research, and not for sale.
- The photos of the first try are from [UVH-26](https://huggingface.co/datasets/iisc-aim/UVH-26) by IISc (CC BY 4.0).
- RF-DETR is by Roboflow (Apache 2.0), [three.js](web/lib/LICENSE-three.txt) is under the MIT licence, the [fonts](web/fonts/LICENSE-fonts.txt) are under the SIL Open Font License, and the road video is from [Coverr](https://coverr.co).

The name comes from the words on Indian trucks: "Buri nazar wale tera muh kala".
