# bluewaikiki_map

BlueWaikiki의 **지도 데이터 수집·보관·조회 전용 프로젝트**. 이 저장소의 독립 PostGIS와 BlueWaikiki 대시보드의 공용 PostgreSQL을 역할별로 병행할 수 있는 **하이브리드 DB 설계**입니다. 지도 기능에 공용 PostgreSQL을 사용하지 않습니다.

## 임시 웹 지도 (HTML + JavaScript)

DB와 지도 다운로드를 준비하기 전에도 **버스타이머와 동일한 지도 스타일**을 바로 확인할 수 있습니다.

- `web/index.html` — 브라우저 전체 화면 지도, 이동·확대·축소·오른쪽 내 위치 및 **2D/3D 전환 버튼**
- `web/map.js` — OpenMapTiles `building` 레이어의 `render_height`/`render_min_height`로 3D 건물 입체화. 3D 진입 시 최소 줌 15.5를 적용하고, 줌 17.5 이하에서는 45°로 내려다봅니다. **속성이 있는 건물은 연주황 `#F5C79F`에 투명도 30%, 그 외 건물은 기존 베이지 `#DDCEB5`에 투명도 50%.** 3D에서는 겹치는 도로명 표시를 숨기고 2D에서는 복원
- `web/field-view.js` — 기본 지도·제주여행 지도 공통 **3D 현장 시점**. 줌 17.5부터 현재 위치와 확대 수준을 유지하면서 거리 묘사를 켭니다. 3D에서는 줌 17.5~20 사이를 확대할수록 운전석 전방 시점에 가까워집니다. 드라이브와 같은 화면 비율별 화각과 수평선 위치를 사용합니다. 줌 16.7 이하에서 기본 지도는 45° 조감도를 유지하고 제주여행 지도는 평면으로 돌아갑니다. **3D 현장** 버튼을 누르면 가까운 도로에 맞춰 줌 20으로 바로 이동합니다. 버튼으로도 전환하고, 두 손가락 비틀기나 마우스 오른쪽 드래그로 둘러볼 수 있습니다. 회전 버튼, 북쪽 정렬(N), 35m 이동도 지원합니다. 도로 방향 버튼은 55m 이내의 가까운 실제 지상 도로의 축에 시점을 맞춥니다. 모바일 제주 지도는 현장에선 여행 일정을 접고, 필요하면 다시 펼칠 수 있습니다. 현장에서는 기존 OpenStreetMap 벡터 타일에 포함된 도로·지형 분류·건물 외곽선을 사용합니다. 현장에서는 평면 지도의 도로 스타일을 끄고 실제 도로 중심선을 따라 미터 단위로 보도·연석·차도·차선을 다시 그립니다. 맑은 아침빛, 넓은 대로, 색이 다른 건물 외벽과 창문, 방향성 그림자와 3D 가로등을 제공합니다. 원본 지도의 도로 폭 설정은 평면 지도에만 적용됩니다. 국내 도로는 원본 OSM에 등록된 차선 수를 우선 적용하며, 값이 없는 도로만 등급별로 추정합니다. 도로 폭, 창문·가로등 위치는 실측이 아닌 그래픽 연출입니다. 창에는 시선에 따라 하늘빛과 주변 건물의 외곽·높이를 활용한 반사 명암을, 차도에는 차선 아래로 잘라 낸 불균일한 젖은 노면 반사를 적용합니다. 도로 반사는 실시간 거울 반사가 아닌 재질 연출입니다. 반사 버튼으로 끌 수 있고 모션 감소 설정에서는 수면 효과가 정지합니다. 실제 거리 사진, 보행 가능 여부, 실측 건물 높이를 제공하지는 않습니다.

- `web/street-layer.js`와 `web/street-scene.js`는 MapLibre의 3D 깊이 버퍼를 드라이브 모드와 공유하는 WebGL 2 사용자 레이어입니다. 도로 중심선과 건물 외곽선을 기준으로 주간 유리 외벽, 노면, 차선, 하늘과 구름을 그립니다. 가까운 도로에는 드라이브의 차량과 나무 모델을 반복 배치합니다. 차량은 정적 모형이며 신호, 횡단보도, 표지판은 경관 연출입니다. 실시간 교통 상황이나 길 안내에는 사용할 수 없습니다. 야간에는 기존 네온 외벽과 노면 반사를 유지합니다.

- `web/map.js` — 프레임워크 독립 MapLibre 지도 모듈 (추후 React/Vue 등에서 재사용)
- `web/feature-inspector.js` — 도로·건물 클릭 시 선택 강조 및 실제 벡터 타일 속성 조회
- `web/main.js` — 도로·건물 속성 모달, GeoJSON 원본 확인·복사. 우측 **⚙ 도로 폭 설정**에서 평면 지도 아스팔트 도로 폭(프로젝트 기본 2.0배, 0.5~3배)과 황색 중앙선(프로젝트 기본 1.50px·줌 17)을 각각 실시간 조절하고 브라우저에 저장(기본값 복원 가능)
- `web/styles/bus_transit_style.json` — 버스타이머 스타일 기반 사용자 지정 지도. `motorway` 6차로, `trunk`/`primary` 4차로, `secondary`/`tertiary` 2차로, `minor`/`service` 왕복 공유 1차로(폭 0.5배)를 적용. `oneway=1/-1`이면 표시 차로 수와 도로 폭 절반, 2차로 이상이면 중앙선·차로 구분선 표시. 노면 `#656C74`(아스팔트 회색), 외곽 `#414953`(짙은 회색), 중앙선 `#F4C542`(황색 실선), 차로선 `#FFFFFF`(백색 점선)을 사용하고 `surface`별 스타일은 아직 미적용
- **확정 도로 기본 디자인 (2026-11-12)**: 지도 스타일 JSON 자체에 아스팔트 도로 폭 2.0배, 중앙선 1.50px(줌 17)를 적용. 위젯은 같은 기본값을 보여주며 기본값 복원도 동일. 기존 브라우저 v1/v2 개인 설정은 새 기본값 적용을 위해 자동 이전하지 않음.
- 벡터 지도: OpenFreeMap 제공 / OpenMapTiles 형식 / OSM 원천
- 초기 중심: 부산 연제구, 줌 14
- 지도 페이지는 PostGIS가 없어도 표시됩니다. `/health`는 웹 준비 상태, `/v1/health/db`는 별도 PostGIS 상태 확인입니다.
- 정류장·버스 노선 정보는 아직 연동하지 않습니다.

간단한 미리보기: `cd web && python3 -m http.server 8000` → `http://localhost:8000/`

### BlueWaikiki 대시보드 웹 빌드

저장소 루트의 `package.json`에 `build:web`을 등록했습니다. 대시보드의 **웹 빌드** 버튼을 누르면 Node.js 빌드 컨테이너가 `npm ci && npm run build:web`을 수행하며, `web/` 정적 파일을 `dist/`에 복사해 게시합니다.

- 공개 주소: `https://app.bluewaikiki.top/<대시보드 프로젝트 slug>/`
- JS·CSS·스타일 JSON은 **상대 경로**를 사용하므로 하위 경로에서 로드됩니다.
- React/Vite/Flutter 빌드나 DB 설치, PostGIS, API Docker 배포는 필요 없습니다.
- 대시보드에서 GitHub 저장소 `bluehawhy/bluewaikiki_map`을 `main` 브랜치로 연결한 뒤 웹 빌드를 실행하면 됩니다.
- 빌드에 사용하는 패키지 의존성은 없으며 `dist/`는 Git에서 제외됩니다.

별도 로컬 빌드는 `npm ci && npm run build:web` 후 `dist/` 폴더를 정적 파일 서버로 제공하면 됩니다.

기존 FastAPI Docker에서도 웹 루트 `/`로 함께 제공합니다. 대시보드 등록 시 `https://api.bluewaikiki.top/<slug>/` 경로를 지원합니다. DB/서버 배포는 아직 하지 않았습니다.

자세한 구성: [지도 미리보기·프레임워크 연동](docs/MAP_PREVIEW.md).

## 확정 구조

```text
bluewaikiki_map (프로젝트)
├─ map Docker (FastAPI + GDAL/OGR + 야간 순차 수집기)
│  └─ 전용 MAP_DATABASE_URL 또는 PG* -> postgis Docker
├─ postgis Docker (PostgreSQL 16 + PostGIS, 프로젝트 전용)
│  └─ map_postgres_data 영구 볼륨
├─ data/ (ZIP inbox/raw, 임시 변환 작업: 호스트 영구 경로)
└─ 향후 A/B 기능 API (현재 미구현)
   └─ 대시보드 공용 PostgreSQL의 프로젝트 DB: DATABASE_URL
```

- **공용 PostgreSQL**: 대시보드의 기존 DB 생성 기능 그대로 유지. 사용자·인증·일반 API용. 지도 공간 데이터는 저장하지 않음.
- **독립 PostgreSQL + PostGIS**: `bluewaikiki_map` 프로젝트의 지도 Docker가 자체 생성/관리. 다른 DB에 영향 없이 PostGIS 설치·갱신 가능.
- **선택 모달 없음**: 공유/독립은 프로젝트 생성 시 한쪽을 선택하는 정책이 아니며, 용도별 DB를 동시에 연결할 수 있음.
- **API·수집기는 지도 PostGIS만 접속**: `MAP_DATABASE_URL` 또는 `PG*` 사용; `DATABASE_URL`로 자동 폴백하지 않음. 추후 일반 기능은 `app/shared_db.py`로 공용 DB 연결.

## 초기 실행 (독립 Docker Compose)

```bash
cd bluewaikiki_map
bash scripts/init-env.sh
docker compose up -d --build
```

2개 컨테이너(`map`, `postgis`)가 생성됩니다. `postgis`는 외부 포트를 열지 않으며, API만 `127.0.0.1:18083`으로 바인딩합니다. `.env`는 랜덤 DB 비밀번호/API 토큰을 생성하며 Git에 올리지 않습니다. 실제 서버 실행은 별도로 해야 합니다.

초기부터 자동 로그인을 시도하거나 정밀도로지도 ZIP을 자동 다운로드하지는 않습니다. **공식 다운로드 방식·이용 조건 확인 후** `app/downloader.py`에 어댑터를 연결합니다. 현재는 `data/inbox`에 승인된 ZIP + manifest를 넣으면 야간/저부하 시간대에 처리하는 구조입니다.

### ZIP 파일 투입

	a) `data/inbox/busan-sector-01.zip`을 보관합니다. ZIP에는 적어도 하나의 `.shp/.shx/.dbf/.prj` 세트가 있어야 합니다.
	b) 동일 폴더에 다음 `busan-sector-01.json`을 작성합니다 (SHA-256은 ZIP 실제값).

```json
{
  "dataset_key": "busan-sector-01",
  "version": "2026-11",
  "archive": "busan-sector-01.zip",
  "sha256": "<실제 SHA-256 64자리로 변경>",
  "source_name": "국토지리정보원 정밀도로지도",
  "source_url": "https://map.ngii.go.kr/",
  "attribution": "국토지리정보원",
  "usage_rights": "개별 파일의 이용 조건 확인 후 기재"
}
```

성공하면 원본 ZIP은 `data/raw/<dataset_key>/<version>/<sha256>.zip`으로 보관합니다. DB는 신규 자료 전체 적재/검증 후 dataset_key별 활성 버전 포인터만 트랜잭션으로 전환합니다. 실패한 자료는 활성화하지 않으므로 이전 지도는 계속 제공됩니다.

### 조회 API

`MAP_API_TOKEN`을 `Authorization: Bearer ...`로 넣어야 `/v1/*`를 호출할 수 있습니다. `/health`는 웹/API 서버 준비 상태만 표시하며, 독립 DB 상태는 `/v1/health/db`(Bearer 필요)에서 조회합니다.

| 경로 | 데이터 |
|---|---|
| `/health` | 웹/API 서버 준비 상태 (PostGIS 없이 사용 가능) |
| `/v1/health/db` | 독립 PostGIS 및 지도 스키마 준비 상태 (Bearer 필요) |
| `/v1/datasets` | 활성 자료 버전 |
| `/v1/datasets/versions?dataset_key=...` | 자료 버전 이력 |
| `/v1/layers` | 활성 레이어 |
| `/v1/features?layer=...&bbox=minLon,minLat,maxLon,maxLat` | GeoJSON |
| `/v1/tiles/{z}/{x}/{y}.mvt?layer=...` | 벡터 타일 |

## BlueWaikiki 대시보드 연동 주의

현재 대시보드 **Functions는 Dockerfile 단일 서비스만 배포**하며, 저장소 Compose의 `postgis` 컨테이너와 영구 볼륨을 자동 생성하지 않습니다. 이 저장소의 `bluewaikiki.functions.json`은 지도 API를 탐색할 수 있게 하는 설정일 뿐입니다. 완전한 대시보드 원클릭 배포를 위해서는 대시보드에 **프로젝트 Compose·영구 볼륨·네트워크 지원 추가**가 필요합니다.

별도 지도 PostGIS가 준비된 환경에서 지도 API Function에는 **`MAP_DATABASE_URL`**(독립 PostGIS 연결), **`MAP_API_TOKEN`**(비밀값), **`MAP_RUN_SCHEDULER=0`**(영구 파일 마운트 전)을 설정합니다. 대시보드 기본 `DATABASE_URL`은 공용 DB용으로 남겨두며 지도 코드가 읽지 않습니다.

설계: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · 배포 제약: [docs/PLATFORM_DEPLOY.md](docs/PLATFORM_DEPLOY.md) · [다운로드 연동](docs/DOWNLOADER_INTEGRATION.md) · [데이터 정책](docs/DATA_POLICY.md).

### 내 위치와 OSM 차선 자료

- 기본 지도에서는 오른쪽 조준점 **내 위치**를, 제주여행 지도에서는 기존 **내 위치** 버튼을 눌렀을 때만 브라우저에 한 번 위치를 요청합니다. 허용하면 파란 점과 정확도 범위를 그리고, **숨기기** 또는 페이지 이동으로 지울 수 있습니다. 별도 위치 API, 저장, 장시간 추적은 없습니다. 지도 타일 요청에는 일반 지도처럼 표시 중인 대략적인 타일 범위가 포함될 수 있습니다.
- 국내 차선 부가 데이터: © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright). Geofabrik [South Korea 2026-12-11 데이터](https://download.geofabrik.de/asia/south-korea.html)에서 차선 수가 있는 Way 96,102개를 추출했습니다(2026-12-11 21:21:20 UTC). OpenFreeMap way ID가 맞는 경우에만 적용합니다. 태그가 없거나 새로 바뀐 Way의 수치는 추정입니다. 배포된 부가 데이터와 라이선스는 `web/data/osm-lanes/`에 있으며, 생성 방법은 `tools/build-osm-lane-index.py`에 있습니다.

#### 운영 리버스 프록시의 위치 권한

브라우저는 응답 헤더 `Permissions-Policy: ... geolocation=()`가 있으면 위치 요청을 막습니다. 운영 Caddy의 **기존 헤더 규칙**에서 `/bluewaikiki_map/`, `/bluewaikiki_map/index.html`, `/bluewaikiki_map/jeju-2026.html`의 문서 응답만 `geolocation=(self)`로 분리해야 합니다. 모든 다른 경로와 카메라·마이크 등 다른 지시어는 유지합니다. 이미 있는 정책을 바꿔야 하며 서로 충돌하는 동일 헤더를 하나 더 붙이면 안 됩니다. 변경 전 설정을 검증하고, 변경 후 세 지도 경로에서 `(self)`, 무관한 앱에서 `()`가 하나만 반환되는지 확인합니다.
