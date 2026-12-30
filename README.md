# 하늘길 달리기

웹캠 앞에서 뛰고, 앉고, 피하는 온몸 운동 게임입니다.

**바로 해 보기: https://wbmaker2.github.io/interactive-run-game/**

![게임 화면](docs/preview.png)

## 내 컴퓨터에서 시작하기

`게임 시작.command` 를 더블클릭하거나, 터미널에서 `npm install` 후 `npm run dev` 를 실행하고 http://localhost:5188 을 엽니다.
처음 한 번은 동작 인식 모델을 구글 공식 저장소에서 받으므로 인터넷이 필요합니다. `pose_landmarker_full.task` 파일을 `public/models/` 에 넣어 두면 인터넷 없이도 됩니다.

## 하는 방법

| 장애물 | 동작 | 키보드 |
|---|---|---|
| 초록 허들, 빨간 가시, 끊어진 길 | 점프 | ↑ |
| 이빨 문, 레이저 | 앉기 | ↓ |
| 보라색 벽 | 화살표 쪽으로 한 걸음 | ← → |
| 노란 포즈 벽 | 구멍과 같은 신체 모양 만들기 (15가지, 무작위) | D |
| 로봇 | 과녁에 펀치 | F |
| 화살표 길 | 제자리에서 8걸음 뛰기 | 스페이스 연타 |

- 제자리에서 계속 뛰면 점수가 최대 1.5배가 됩니다.
- 시작, 다음 단계, 이어서 하기는 양손을 번쩍 들고 1초 기다려도 됩니다.
- V: 시점 바꾸기, Esc: 잠깐 멈춤

## 점수

통과 순간에 맞추면 완벽 100점, 조금 빠르거나 늦으면 60점입니다. 연속 성공마다 5%씩(최대 2배) 더해집니다.

## 개인정보

영상은 브라우저 안에서만 분석하고 저장하지 않습니다. 인식 모델을 받는 주소를 제외한 외부 연결은 `index.html` 의 보안 정책(CSP)으로 막았습니다.

## 만든 사람을 위한 안내

- `src/motion.ts` 동작 인식 기준값(`T`), `src/course.ts` 단계·속도·판정, `src/world.ts` 3D 화면
- `npm run assets` Blender 로 3D 모델 다시 만들기, `npm test` 자동 테스트
- `http://localhost:5188/?video=/tests/fixtures/person.mp4` (개발 서버 전용) 웹캠 대신 가상 사람 영상으로 시험

## 사용한 것

three.js(MIT), MediaPipe Tasks Vision(Apache-2.0), Jua·Black Han Sans 글꼴(SIL OFL). 캐릭터와 장애물 모델은 이 저장소의 Blender 스크립트로, 단계별 배경음악 5곡은 `src/audio.ts` 코드로 직접 만들었습니다.
