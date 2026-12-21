# DriveScope · 카메라 기반 주행 인지와 제어

**선행차가 감속하면 카메라 기반 제어기는 언제 브레이크를 밟을까?** 전방 카메라에서 선행차를 찾고, 차간거리를 추정해 속도와 제동을 제어했습니다. CARLA에서 매 프레임의 판단과 명령, 다음 프레임의 차량 반응을 연결해 검증했습니다.

**[▶ A2 주행 리플레이 보기 · 15초](https://cocopo11.github.io/cctv-intrusion-detection/replay/)** · [도로 영상에서 세 모델 비교](https://cocopo11.github.io/cctv-intrusion-detection/) · [검출 성능](#실제-도로-객체-검출) · [주행 실패 분석](#폐루프-주행과-실패-분석)

| 대표 사례 · 선행차 감속과 재추종 | 실험에서 확인한 결과 |
|---|---|
| **차량 반응** | 선행차 감속 후 **0.55초**에 첫 제동 명령을 보냈고 **0.60초**에 자차가 감속했습니다. |
| **시간 기준** | 재추종과 목적지 정지에 성공했습니다. 제어 주기 p95는 **56.48 ms**로 50 ms 기준을 넘었습니다. |
| **모델 선택** | 실제 도로 이미지에서 v4가 v3보다 mAP50-95 **1.16%p** 높았습니다. 단기 추적 ID 증가로 주행에는 **v3 FP32**를 유지했습니다. |

[![CARLA 전방 녹화와 첫 제동 명령 시점의 선행차 인식, 차량 상태, 속도·제동 그래프](docs/images/drivescope-a2.png)](https://cocopo11.github.io/cctv-intrusion-detection/replay/)

## 15초 동안 일어난 일

전방 카메라와 인지 결과를 담은 **CARLA 녹화**입니다. [주행 리플레이](https://cocopo11.github.io/cctv-intrusion-detection/replay/)에서 **첫 제동 명령**을 선택하고 **다음 프레임**을 누르세요. 입력과 차량 반응이 시뮬레이션 한 틱만큼 떨어져 있습니다.

| 첫 관측 기준 | 센서 프레임 | 기록 |
|---:|---:|---|
| 4.55초 | 537 | 선행차가 감속했습니다. 이 시점은 평가 기록에서 확인했습니다. |
| 5.10초 | 548 | 자차 속도는 5.09 km/h, 목표 속도는 4.50 km/h였습니다. 첫 제동 명령은 1.5%, 현재 적용값은 0%였습니다. |
| 5.15초 | 549 | 제동 적용값이 1.5%로 바뀌고 속도가 5.04 km/h로 낮아졌습니다. |
| 7.30초 | 592 | 다시 선행차를 따라가기 시작했습니다. |
| 11.00초 → 13.65초 | 666 → 719 | 목적지 제동 후 정지했습니다. |

이 사례는 저속 직선 구간에서 기록한 한 회차입니다. 300개 관측과 299개 명령을 사용했습니다. 마지막 관측에는 다음 명령이 없습니다. 위 시간은 시뮬레이션 경과 시간이며, 처리 지연은 실행 당시의 벽시계로 측정했습니다.

## 시스템 구조

![전방 카메라와 차량 속도에서 인지와 판단, 제어, 다음 관측으로 이어지는 폐루프 구조](replay/assets/architecture.png)

| 모듈 | 구현과 판단 근거 |
|---|---|
| 객체 탐지와 추적 | 전방 RGB 800×450을 640×640 입력에 맞춰 YOLO11n으로 탐지합니다. ByteTrack으로 프레임 사이의 객체를 연결합니다. |
| 도로와 선행차 인식 | 차선 경계와 노면 후보를 구하고 카메라 보정값, 박스 하단, 차로 포함 여부, 추적 이력으로 선행차와 간격을 추정합니다. |
| 판단과 제어 | 추종·감속·정지 상태에서 목표 속도와 가속·제동·조향 명령을 정합니다. 센서 프레임과 명령 번호를 연결해 실제 적용을 확인합니다. |
| 독립 안전 감시와 평가 | 시뮬레이터 정답은 독립 감시와 사후 평가에 사용합니다. 카메라 기반 제어 정책에는 정답 위치나 거리를 제공하지 않습니다. |

실험 환경은 Windows의 CARLA 1.0, WSL2, RTX 5090, Python 3.13, PyTorch 2.14.1, CUDA 13.0, Ultralytics 8.4.224입니다. OpenCV와 NumPy로 영상과 기하 정보를 처리했습니다. 웹 화면은 HTML 비디오와 Canvas, JavaScript, SVG를 사용합니다. 브라우저에서 녹화와 실측값을 함께 재생하며 모델을 새로 실행하지 않습니다.

## 실제 도로 객체 검출

BDD100K 2018의 10초 키프레임을 이용해 보행자·자전거·승용차·오토바이·버스·트럭 6개 클래스를 학습했습니다. 직접 구성한 분할이므로 공식 Detection 2020 점수와 직접 비교하기 어렵습니다.

- v2는 5천 장, v3는 2만 장, v4는 3만 장을 학습했습니다. v4는 COCO 사전 학습 YOLO11n에서 시작했습니다. 검증 1,000장으로 가중치를 선정했고 별도 시험 1,000장으로 비교했습니다.
- v4 학습은 640×640, 배치 16, AdamW, 초기 학습률 0.001, seed 42, AMP, 50 epoch로 진행했습니다. 24,750회 업데이트했고 학습 중 검증 mAP50-95가 가장 높았던 49번째 epoch를 사용했습니다.

![v4 학습 손실과 검증 지표](replay/assets/training_curves.png)

### 독립 시험 결과

정답 객체 12,475개를 포함한 동일한 1,000장에서 측정했습니다. AP는 confidence 0.001과 NMS IoU 0.6을 사용했습니다. Micro 지표는 confidence 0.4, NMS IoU 0.5, 매칭 IoU 0.5 기준입니다. 표의 단위는 %입니다.

| YOLO11n | mAP50 | mAP50-95 | Micro Precision | Micro Recall | Micro F1 |
|---|---:|---:|---:|---:|---:|
| COCO 원본 | 27.32 | 15.79 | 88.41 | 28.73 | 43.37 |
| v2 | 40.87 | 23.91 | 87.41 | 50.41 | 63.95 |
| v3 | 45.97 | 26.62 | 89.25 | 52.58 | 66.17 |
| **v4** | **47.50** | **27.78** | **90.23** | **53.06** | **66.82** |

![동일한 도로 이미지에서 네 모델의 성능 비교](replay/assets/model_comparison.png)

v4와 v3의 mAP50-95 차이는 +1.16%p였습니다. 같은 이미지를 쌍으로 재표집한 95% 구간은 +0.10~+2.23%p입니다. 학습 이미지 구성과 업데이트 횟수도 함께 바뀌어 성능 차이 중 데이터 규모의 기여분만 분리하기는 어렵습니다.

![클래스별 AP와 재현율](replay/assets/class_comparison.png)

- 승용차 오탐은 652건에서 587건으로 줄었습니다.
- 보행자 미탐은 802건에서 788건으로 감소했지만 야간에는 182건에서 183건으로 늘었습니다. v4가 찾은 작은 보행자는 551개 중 34개였습니다.
- 오토바이 재현율은 20%에서 25%로 올랐습니다. 정답이 18장에 20개뿐이어서 4건과 5건의 차이입니다. v4의 재현율 95% 구간은 5.26~47.06%입니다.

## FP32와 FP16 비교

검출 정확도는 BDD100K 검증 1,000장에서, 처리량은 저장한 CARLA 전방 RGB 928장에서 측정했습니다. 주행 인지 입력은 배치 1, TF32 비활성으로 맞추고 매회 48장 예열 후 순서를 교차해 네 번씩 측정했습니다. 인지 시간은 전처리부터 탐지·추적·차로·거리 추정까지입니다. 센서 전송과 제어는 제외했습니다.

| 구성 | 검증 mAP50-95 (%) | 인지 p95 / p99 (ms) | 인지 FPS | 최대 할당 (MiB) |
|---|---:|---:|---:|---:|
| v3 FP32 | 27.57 | 35.31 / 48.38 | 70.71 | 182.60 |
| v3 FP16 | 27.54 | 37.20 / 54.50 | 65.52 | 59.90 |
| v4 FP32 | 29.14 | 34.08 / 47.16 | 71.30 | 182.60 |
| v4 FP16 | 29.12 | 38.09 / 54.11 | 62.49 | 59.90 |

![정밀도와 오프라인 인지 속도 비교](replay/assets/accuracy_speed.png)

FP16은 최대 메모리 할당량을 줄였지만 두 모델 모두 처리량이 떨어졌습니다. FP32에서 3프레임 이하로 관측된 ID 비율은 v3 7/32개(21.88%), v4 12/29개(41.38%)였습니다. 증가폭이 사전 허용폭 5%p를 넘었습니다. 동일 입력의 지정 선행차 판단은 두 모델 모두 706/706장에서 일치했습니다. 단기 ID 증가가 차량 제어를 악화시켰다고 단정할 수 없습니다.

## 폐루프 주행과 실패 분석

Town10HD_Opt에서 목표 지점 11.5 m, 순항 약 5 km/h의 직선 주행을 검증했습니다. v3·v4 각각 8회씩 시도해 종료점 도달은 **11/16회**, 기능 통과는 v3 4/8회와 v4 5/8회였습니다. 시간 초과 4회와 호스트 중단 1회를 포함해 **실시간 기준까지 통과한 주행은 0/16회**였습니다.

![장면별 주기와 명령 반환 지연](replay/assets/closed_loop.png)

위 그림은 기존 비교와 별도 진단에서 기능을 통과한 v3 FP32 녹화를 한 회씩 선별한 것입니다. A2의 26.30 FPS는 처리량 기준 20 FPS를 넘었습니다. 제어 주기와 명령 반환 p95는 각각 56.48 ms와 55.70 ms로 두 항목 모두 50 ms를 초과했습니다. 200 ms를 넘긴 명령도 없어야 합니다.

**센서 수신과 인지 시간을 분리해 측정했습니다.** CUDA Graph 적용과 차로 계산 병행 후 직선 주행에서 인지 p95는 37.13→19.51 ms, 전체 주기는 65.47→55.68 ms였습니다. RGB 수신은 34.09→34.35 ms였습니다. 기존 두 회차와 별도 한 회차의 비교여서 각 변경의 효과를 분리할 수 없습니다.

**후속 A3는 안전 중단됐습니다.** 그림에서 소개한 이전 정차 차량 접근과 다른 회차입니다. 856번 프레임에서 RGB 수신이 206.47 ms 걸려 200 ms 기한 안에 새 명령을 보내지 못했습니다. 그 시점의 관측 속도는 0 m/s, 시뮬레이터 정답 간격은 2.236 m였습니다. 이후 안전 복구 21틱에서 정지를 확인했습니다. 후속 세 회차는 기능 통과 2/3회, 실시간 통과 0/3회로 따로 집계했습니다.

![반환된 주기의 지연 분포와 별도 안전 중단 사례](replay/assets/latency_distribution.png)

## 주행영상 분석과 사람 검수

[도로 영상 비교 데모](https://cocopo11.github.io/cctv-intrusion-detection/)에서 동일한 장면을 COCO 원본, v2, v3로 바꿔 보세요. 탐지 박스와 관측 ID, 대표 프레임 5개의 **Inkling 2 Mini** 설명을 대조할 수 있습니다. 공개 화면은 사전 분석 결과를 읽고 모델별 검수 상태와 메모를 현재 브라우저에 저장합니다.

로컬 서비스는 MP4 업로드와 형식 검증, SQLite 작업 큐, YOLO11n·ByteTrack 분석, Inkling 설명, 프레임별 사람 검수 기록을 연결합니다. Inkling 설명에서 누락이나 모순을 발견하면 원본 이미지와 탐지 좌표를 직접 확인합니다. 예를 들어 60번 프레임에서 세 검출기는 왼쪽 빨간 차에 박스를 그렸지만 설명에는 대응 박스가 없다고 나왔습니다. 설명은 검수 참고 자료이며 제어에 사용하지 않습니다.

[서비스 시연 안내](docs/demo_guide.md) · [정적 데모 사용법](docs/public_demo.md) · [Inkling 출력 검증](docs/inkling_output_stabilization.md)

## 로컬에서 결과 확인하기

Python 3으로 아래 명령을 저장소 루트에서 실행합니다. 이미 계산한 수치를 읽기 때문에 GPU와 CARLA, 가중치가 필요하지 않습니다. 종료는 Ctrl+C입니다.

```bash
python -m http.server 8080 --bind 127.0.0.1 --directory replay
```

브라우저에서 `http://127.0.0.1:8080/`을 열면 영상과 속도·제동 그래프, 결과표가 나타납니다. **주행 영상 재생**을 누르거나 그래프에서 시점을 선택하세요. 영상 파일을 읽지 못해도 기록된 관측을 탐색할 수 있습니다. 두 화면을 연결할 때는 기존 `demo/`의 내용을 정적 사이트 루트에, `replay/`를 그 아래 같은 이름의 하위 폴더에 둡니다.

## 주행영상 검수 서비스 설치와 실행

[환경 구성 및 패키지 버전](docs/environment_repro.md)을 따라 WSL2에서 웹 서버, YOLO, Inkling 환경을 준비합니다. 웹 서버와 단일 GPU 워커는 별도 프로세스로 실행됩니다. 공개 저장소의 검수 서비스 기본 주소는 `http://127.0.0.1:8765/`입니다. Pages의 **도로 영상 비교**는 사전 분석 결과를 사용하므로 이 설치가 필요하지 않습니다.

```bash
# 저장소 루트에서 사전 환경·포트·잠금 점검
./scripts/run_mvp.sh --check-only

# 웹 서버와 GPU 워커를 시작한 뒤 http://127.0.0.1:8765/ 접속
./scripts/run_mvp.sh

# 안전 종료 (실행 터미널에서 Ctrl+C 또는 별도 터미널에서 실행)
./scripts/stop_mvp.sh
```

초기 선택은 **기본 모델 (YOLO11n COCO)**입니다. **주행 특화 v2 — 실험**과 **주행 특화 v3 — 실험**도 선택할 수 있습니다. `.pt` 가중치는 저장소에서 제외됩니다. 로컬 가중치가 없거나 SHA-256이 다르면 해당 실험 모델에 사용 불가 사유가 표시됩니다. 공개 데모에서는 가중치 없이 세 모델의 저장된 결과를 볼 수 있습니다. [환경 설정](docs/environment_repro.md) · [시연 가이드](docs/demo_guide.md)

1. 업로드는 MP4만 지원합니다. 파일은 200 MB 이하, 길이는 180초 이하여야 합니다.
2. 대표 프레임을 고르고 원본과 탐지 박스, Inkling의 설명을 대조합니다. 박스를 선택하면 해당 객체를 강조합니다.
3. 검수 상태와 메모는 로컬 서비스에서 분석 원본과 별개로 저장합니다. 공개 데모에서는 해당 브라우저에만 저장합니다.

<details>
<summary>기존 BDD100K v2 학습, 고정 평가 및 테스트 재현 명령</summary>

아래 명령은 기존 영상 분석 서비스와 v2 실험용입니다. 위의 v4 및 CARLA 결과는 저장한 측정값을 제공합니다. BDD100K 자료는 해당 사용 조건을 확인하고 별도로 준비해야 합니다.

가상환경(`~/.venvs/cctv-web`, `~/.venvs/cctv-yolo`, `~/.venvs/cctv-inkling`) 설치 및 잠금 파일은 [`docs/environment_repro.md`](docs/environment_repro.md)와 `envs/*.lock.txt`를 참고하세요.

```bash
# 저장소 루트에서 실행

# 1) 공개 주행영상 샘플 준비 (commaai/comma2k19 MIT -> samples/driving_01.mp4)
~/.venvs/cctv-yolo/bin/python tools/prepare_driving_sample.py

# 2) BDD100K 2018 6클래스 부분집합 준비 (v1 1k -> v2 5k/1k/1k, ~/datasets/에 생성)
~/.venvs/cctv-yolo/bin/python tools/prepare_bdd100k_yolo.py
~/.venvs/cctv-yolo/bin/python tools/prepare_bdd100k_yolo_v2.py

# 3) YOLO11n 주행 파인튜닝 v2 학습 (5,000장, 50에포크, AdamW lr0=0.001, seed=42)
~/.venvs/cctv-yolo/bin/python tools/train_yolo_drive.py \
  --data configs/yolo_finetune/bdd100k_6cls_v2.yaml \
  --weights yolo11n.pt --name train_v2_50ep_seed42 \
  --epochs 50 --batch 16 --imgsz 640 --seed 42 \
  --optimizer AdamW --lr0 0.001

# 4) 고정 기준 최종 평가 (원본 / v1 / v2 -> test_v2 1,000장 비교)
~/.venvs/cctv-yolo/bin/python tools/compare_yolo_v2_final.py --freeze-only
~/.venvs/cctv-yolo/bin/python tools/eval_yolo_drive.py --weights yolo11n.pt --dataset-root ~/datasets/bdd100k_yolo_v2_test_view --split test --allow-final-test --manifest runs/yolo_finetune/eval_final_test_v2/manifest_test_v2_alias.json --out runs/yolo_finetune/eval_final_test_v2/test_v2_1000_pretrained.json
~/.venvs/cctv-yolo/bin/python tools/eval_yolo_drive.py --weights runs/yolo_finetune/train_v2_50ep_seed42/weights/best.pt --dataset-root ~/datasets/bdd100k_yolo_v2_test_view --split test --allow-final-test --manifest runs/yolo_finetune/eval_final_test_v2/manifest_test_v2_alias.json --out runs/yolo_finetune/eval_final_test_v2/test_v2_1000_v2_best.json
~/.venvs/cctv-yolo/bin/python tools/compare_yolo_v2_final.py

# 5) 로컬 웹 서비스 실행 또는 CLI 단독 파이프라인 실행
./scripts/run_mvp.sh
python3 tools/drive_review.py --video samples/driving_01.mp4

# 6) 자동화 테스트 실행
~/.venvs/cctv-web/bin/python -m unittest discover -s tests -p 'test_*.py' -v
~/.venvs/cctv-yolo/bin/python -m unittest tests/test_yolo_eval.py -v
```

</details>

<details>
<summary>업로드 제한, 모델별 설정과 저장 위치</summary>

| 구분 | 기본값 / 제한 | 비고 |
| --- | --- | --- |
| **업로드 형식·크기·길이** | `.mp4` 전용 · 최대 `200 MB` · 최대 `180초` | 크기 초과 시 `413` 즉시 중단, `--probe-only` 디코딩 실패 시 `400` 거부 |
| **YOLO 모델 선택** | 기본값 `yolo11n_coco_default`, 실험 선택 `yolo11n_drive_v2_exp`, `yolo11n_drive_v3_exp` | 등록된 `model_id`만 허용, SHA-256 누락·불일치 시 사용 불가 표시(대체 금지) |
| **YOLO 기본 설정** | `classes=person,bicycle,car,motorcycle,bus,truck`, `conf=0.4`, `iou=0.5`, `imgsz=640`, `max_keyframes=5` | UI에서 모델·`classes`·`conf`·`max_keyframes`·`skip_inkling` 조정 가능 |
| **Inkling 기본 설정** | `thinkingmachines/Inkling-2-Mini`, `max_model_len=4096`, `gpu_memory_utilization=0.86`, `max_new_tokens=768` (재시도 최대 1회 `896`), `reasoning_effort=none`, `temperature=0.2` | NVFP4+MXFP8 네이티브 실행(vLLM), 일부 설명 최종 실패 시 `partial` 상태 집계 |

`runs/`, `datasets/`, `*.pt`는 `.gitignore`로 Git 추적에서 제외됩니다.
- `runs/uploads/`: 업로드 MP4 (`<upload_id>_<filename>`)
- `runs/jobs/jobs.sqlite3`: SQLite 영속 작업 큐 DB 및 작업 로그
- `runs/drive_review/<run_id>/`: 분석 원본 아티팩트 (`summary.json`, `detections.json`, `keyframes.json`, `keyframes/`, `inkling/`, `logs/`)
- `runs/user_reviews/<run_id>.json`: 프레임별 사람 검수 상태·메모(분석 원본과 분리 저장)

</details>

<details>
<summary>기존 CCTV 침입 감지 도구 실행</summary>

별도 데모에서는 첫 프레임에 다각형 관심 영역을 지정하고, 사람의 박스 중심점이 영역 안에 들어오면 스냅샷과 경보를 남깁니다. `zone.json`, `snapshots/`, `alerts.json`을 사용하며 Flask 대시보드 포트는 5000입니다. Discord 알림 설정은 로컬에서 관리합니다.

```bash
python intrusion.py
```

</details>

## 데이터와 모델 사용 조건

- 저장소 코드는 [Apache License 2.0](LICENSE)을 따릅니다. 외부 모델·데이터에는 각 제공처의 조건이 적용됩니다.
- YOLO11n 기본 모델은 COCO로 사전 학습한 Ultralytics 가중치입니다. [Ultralytics 사용 조건](https://www.ultralytics.com/license)에서 AGPL-3.0과 상용 라이선스 범위를 확인할 수 있습니다. 도로 실험용 v2·v3·v4 가중치는 저장소에 포함되지 않습니다.
- Inkling 2 Mini(`thinkingmachines/Inkling-2-Mini`)는 Thinking Machines Lab의 Apache-2.0 공개 가중치를 사용합니다. 실험 환경에서 약 30.3~31.2 GiB의 VRAM을 사용했습니다. 별도 장비에서 같은 실행 환경을 재구성하는 과정은 검증하지 않았습니다.
- 기존 도로 데모 영상 `driving_01.mp4`의 출처는 `commaai/comma2k19`입니다. 해당 자료는 MIT 라이선스로 제공됩니다. 실제 차량 수와 추적 정확도를 평가할 정답 ID는 없습니다.
- BDD100K 데이터와 라벨의 사용 범위는 제공처 약관을 따릅니다. 기존 [v2 시험](docs/yolo_finetune_v2_final_eval.md)과 [v3 시험](docs/yolo_finetune_v3_final_eval.md)은 위의 독립 시험과 평가 대상을 구분합니다. [기존 영상별 관찰 기록](docs/yolo_v3_service_and_multivideo_eval.md)도 확인할 수 있습니다.

## 적용 범위와 다음 연구

카메라 기반 거리는 평면 가정에 민감했고, 선행차 추종과 감속 시나리오에서 정답보다 평균 약 0.62 m 크게 추정했습니다. 현재 검증 범위는 저속 직선 주행입니다. 소형·야간 보행자 검출, 가림 뒤 재등장, 거리 편향과 센서 지연을 더 검증해야 합니다. 복합 도로와 실차 안전성은 확인하지 않았으며 E2E 주행은 향후 연구 주제입니다.

**자료 출처** · [BDD100K](https://github.com/bdd100k/bdd100k/blob/master/doc/source/license.rst) · [Ultralytics](https://www.ultralytics.com/license) · [CARLA UE5](https://github.com/carla-simulator/carla/tree/ue5-dev)

## 주행 녹화와 출처

주행 리플레이에는 완성된 A2 영상 한 편(1280×720, 20 FPS)과 300개 관측이 있습니다. 마지막 관측에서는 명령을 보내지 않았습니다. 카메라 원본 묶음, 다른 시나리오 녹화, BDD100K 원본과 라벨, 가중치, 실행 로그는 제공하지 않습니다.

[CARLA 1.0](https://carla.org/2026/11/17/release-1.0/)에서 Town10HD_Opt 맵과 vehicle.tesla.model3를 사용했습니다. 영상과 대표 화면에는 인지 결과와 제어 정보를 덧붙였습니다. Computer Vision Center (CVC), Universitat Autònoma de Barcelona (UAB) 및 CARLA 기여자에게 출처를 밝힙니다. [CARLA 전용 에셋](https://github.com/carla-simulator/carla/blob/3ea166118d2c3c094b13b15c5b7a66a9a279998d/README.md)은 CC BY로 표시되며 제3자 콘텐츠의 권리는 각 제공자에게 있습니다. 영상과 화면에는 저장소 코드 라이선스가 일괄 적용되지 않습니다.

[영상 크레딧과 이용 조건](https://cocopo11.github.io/cctv-intrusion-detection/replay/#credits) · [Unreal Engine 이용약관](https://www.unrealengine.com/eula/unrealengine) · [Epic 콘텐츠 이용약관](https://www.unrealengine.com/eula/content)
