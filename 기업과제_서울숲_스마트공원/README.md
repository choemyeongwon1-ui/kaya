# 기업과제(한국종합기술) — 서울숲 취약지역 진단·개선 대시보드

2026-2 AI-CCS 학부생 주제 01 「AI 기반 이용자 맞춤형 스마트 공원 이용 프로그램 대시보드」의 서울숲 1차본입니다.
필수 범위(모듈 1 + 취약지역 분석)를 공개 데이터로 계산했고, 팀 컨셉 **"만족도 높은 공원"**(쾌적 시간, 만족도 격차 지도)을 더했습니다. (기준일 2026-11-14)

### ▶ [**대시보드 열기**](https://choemyeongwon1-ui.github.io/shushu/%EA%B8%B0%EC%97%85%EA%B3%BC%EC%A0%9C_%EC%84%9C%EC%9A%B8%EC%88%B2_%EC%8A%A4%EB%A7%88%ED%8A%B8%EA%B3%B5%EC%9B%90/) ◀

<sub>GitHub Pages 주소이며 main에 병합된 뒤 열립니다. 저장소에서 `.html`을 누르면 코드만 보입니다. 기상·대기 값은 열 때마다 실시간으로 불러옵니다.</sub>

## 두 가지 버전

| 파일 | 내용 |
|---|---|
| `서울숲_진행현황_대시보드.html` | **수정 후.** 팀 컨셉(쾌적 시간·만족도 격차 탭)을 반영한 현재본. `index.html`이 이 파일로 연결됩니다 |
| `서울숲_진행현황_대시보드_수정전.html` | **수정 전.** 컨셉 반영 전 내용(진행현황·취약지역·개선안·모듈 1·특화전략)까지만 담은 보관본 |
| `analysis/dashboard_template_수정전.html` | 수정 전 보관본의 템플릿 |

## 팀 컨셉: 만족도 높은 공원

- **쾌적 시간**: 06~21시 중 비·추위·미세먼지·더위·자외선 기준을 모두 통과한 시간을 격자마다 셉니다. 햇볕에 노출된 칸은 더위와 자외선을, 도로에 가까운 칸은 미세먼지를 더 높게 봅니다.
- **만족도 격차 지도**: 설문 구역 8곳의 취약도와 설문 만족도를 겹쳐 우선 개선 / 숨은 위험 / 운영 문제 / 유지로 나눕니다. 설문 전이라 화면의 만족도는 팀 가설값이고, 탭 안의 입력칸에 설문 평균을 넣으면 판정이 바뀝니다(입력은 브라우저에 저장).

## 폴더

| 경로 | 내용 |
|---|---|
| `analysis/01_fetch.py` | 공개 데이터 수집 (OSM, Landsat·Sentinel-2·WorldCover·DEM, Open-Meteo). API 키 불필요 |
| `analysis/02_vulnerability.py` | 20m 격자 취약도(열·혼잡·접근성·대기), 우선 구역, 개선 시나리오 |
| `analysis/03_climate.py` | 모듈 1 임계치 발생 통계와 현재 스냅샷 |
| `analysis/05_concept.py` | 팀 컨셉 산출: 쾌적 시간 판정 자료와 설문 구역. 일사량 자료(`sw.json`)가 없으면 내려받습니다 |
| `analysis/04_build.py` | `dashboard_template.html`에 결과를 넣어 대시보드 생성 |
| `analysis/10_evidence.py` | 근거 보강 탭 자료: 에어코리아 강변북로(도로변)·성동구(도시대기) 3개월 실측 비교, 서울숲역·뚝섬역 시간대별 하차(열린데이터광장 OA-12252)와 출입구 유입 가중치 검토안. 에어코리아 인증키는 `.env`의 `AIRKOREA_SERVICE_KEY`(깃허브에 올리지 않음), 키가 없으면 대기 비교만 건너뜁니다. 「머무는 숲」 목표 2의 '근거 보기' 단추(`recovery-station/needs/evidence-open.js`)가 이 탭을 창으로 띄웁니다 |
| `analysis/06_needs.py` | 맞춤 추천 화면용 자료(공원 안 화장실·벤치·쉼터, 공원 밖 무료 장소, 지도 배경). `python -I analysis/06_needs.py .` |
| `analysis/08_programs.py` | 맞춤 추천 화면용 서울숲 프로그램(서울시 공공서비스예약). 환경변수 `SEOUL_KEY`(서울 열린데이터광장 인증키) 필요. `python -I analysis/08_programs.py` |
| `analysis/07_legal.py` | 맞춤 추천 화면용 법적 구역(공원·하천구역·유수지·정수장 부지). 브이월드 연속지적도 + 토지이음 조회. 환경변수 `VWORLD_KEY`(브이월드 인증키) 필요. `python -I analysis/07_legal.py .` |
| `recovery-station/` | 팀 대시보드 「서울숲, 머무는 숲」의 빌드본. `needs/`는 여기에 더한 **맞춤 추천·산책 코스 화면**(시민·관리자)이며 설명은 [`recovery-station/needs/README.md`](recovery-station/needs/README.md)에 있습니다 |
| `output/` | GIS 산출물(`.gpkg`, `.csv`)과 대시보드용 JSON. 쾌적 시간 격자는 `seoulforest_comfort_grid.*` |

## 다시 만들기

`data/raw/`는 팀 `.gitignore` 규칙대로 올리지 않았습니다. 이 폴더에서 아래 순서로 실행합니다.

```
python analysis/01_fetch.py .
python analysis/02_vulnerability.py .
python analysis/03_climate.py .
python analysis/05_concept.py .
python analysis/10_evidence.py .
python analysis/04_build.py .
```

필요 패키지: geopandas, rasterio, networkx, scipy, requests, pandas. 위성 검색 결과는 실행 날짜에 따라 장면이 늘 수 있어 수치가 조금 달라질 수 있습니다.

`analysis/dashboard_template.html`에서 고치는 곳 (고친 뒤 `04_build.py`만 다시 실행):

- 진행상태 표: `PROGRESS` 배열
- 구역별 만족도 가설값과 근거: `HYPO`, 항목 중요도 가설값: `IMP_H`
- 설문 구역 구분은 `analysis/05_concept.py`의 `SZ` (고친 뒤 `05_concept.py`부터 다시 실행)

## 주의할 점

- OSM 서울숲 경계에 **뚝도아리수정수센터(60,214㎡)** 가 들어 있어 제외했습니다. **청계천용수공급지**는 부지 성격을 확인하기 전까지 보류 구역으로 두었습니다.
- 열만 실측 위성 자료이고, 대기는 도로 거리, 접근성·혼잡은 보행망 기반 대리지표입니다. 현장 계수와 만족도 설문은 아직 하지 않았습니다.
- 지표 가중치(열 35·접근성 25·대기 25·혼잡 15)와 지표 안의 배분은 근거 문헌이나 전문가 조사 없이 정한 가안입니다. 취약 등급도 상위 20%라는 상대 기준입니다.
- 개선 후 수치는 시나리오 추정입니다.
- **쾌적 시간의 가정**: 햇볕 아래 체감 가산 3℃, 도로변 미세먼지 가산 20%, 추위 기준 0℃는 측정 근거가 없는 가정입니다. 대시보드에서 값을 바꿔 볼 수 있고, 현장 측정으로 확인이 필요합니다. 미세먼지는 CAMS 모델값이라 실측과 차이가 납니다.
- **만족도는 가설값**: 설문 전까지 화면의 만족도와 4분면 판정은 조사 결과가 아닙니다. 11~12월 조사라 여름 더위 항목은 회상 응답이 됩니다.
