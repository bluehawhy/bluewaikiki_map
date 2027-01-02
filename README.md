# bluewaikiki_map

BlueWaikiki의 **지도 데이터 수집·보관·조회 전용 프로젝트**. 이 저장소의 독립 PostGIS와 BlueWaikiki 대시보드의 공용 PostgreSQL을 역할별로 병행할 수 있는 **하이브리드 DB 설계**입니다. 지도 기능에 공용 PostgreSQL을 사용하지 않습니다.

## 블루와이키키 지도

- 처음에는 부산 시청 일대를 2D로 엽니다. 상단에서 현재 불러온 타일의 장소명과 도로명, 위도·경도를 검색합니다. 음식점·카페·편의점·주차장은 지도 중심에서 가까운 순으로 보여 줍니다.
- 장소나 건물, 도로를 선택하면 기기에 저장하거나 좌표 링크로 공유할 수 있습니다. 원본 속성과 GeoJSON 복사는 지도 데이터에서 제공합니다.
- 2D는 최대 확대에서도 평면을 유지합니다. 건물 높이에 따른 지붕색, 윤곽선과 그림자를 표시합니다. 줌 15부터 16까지 도로를 단계적으로 전환합니다. 평면과 거리 보기에서 같은 지도 좌표에 차선을 배치합니다. 교차로 안에서는 차선 표시를 끊으며 분리된 일방통행 도로는 맞은편 도로와의 간격에 맞게 폭과 표시 차선 수를 제한합니다. 상세 정보에는 원본 OSM 차로 수를 유지합니다. 차선 정보가 없으면 도로 등급으로 추정합니다.
- WebGL 2를 시작할 수 없는 환경은 OpenLayers 캔버스에서 같은 벡터 타일과 차로 데이터를 사용합니다. 이 환경에서는 3D 및 거리 시점이 지원되지 않습니다.
- 두 손가락을 비틀어 회전하고 나침반으로 북쪽을 맞춥니다. 2D와 3D를 전환해도 회전 방향을 유지합니다.
- 근거리 3D에서는 카메라를 감싼 건물을 숨기고 화면 중심과 가까운 도로까지 시야를 가리는 건물만 반투명하게 표시합니다. 건물 본체와 외벽, 창문, 선택 표시가 같은 높이 기준을 사용합니다. 거리 보기 최대 확대에서는 눈높이를 약 1.7m로 맞춥니다.
- 3D는 줌 17.5까지 45° 조감도를 유지하고 줌 20에서 전방 시점이 됩니다. 거리 보기는 가까운 도로에 맞춰 진입합니다. 설정에서 회전, 35m 이동, 평면·조감도 도로 폭과 중앙선 굵기, 거리의 야간 조명과 반사를 조절합니다.

- `web/street-layer.js`와 `web/street-scene.js`는 MapLibre의 3D 깊이 버퍼를 드라이브 모드와 공유하는 WebGL 2 사용자 레이어입니다. 도로 중심선과 건물 외곽선을 기준으로 주간 유리 외벽, 하늘과 구름을 그립니다. 노면과 차선은 MapLibre가 한 번만 그립니다. 가까운 도로에는 드라이브의 차량과 나무 모델을 반복 배치합니다. 차량은 정적 모형이며 신호, 횡단보도, 표지판은 경관 연출입니다. 실시간 교통 상황이나 길 안내에는 사용할 수 없습니다. 야간에는 기존 네온 외벽과 노면 반사를 유지합니다.

- 벡터 지도: OpenFreeMap 제공 / OpenMapTiles 형식 / OSM 원천
- 초기 중심: 부산 연제구, 줌 16.2
- 지도 페이지는 PostGIS가 없어도 표시됩니다. `/health`는 웹 준비 상태, `/v1/health/db`는 별도 PostGIS 상태 확인입니다.
- 정류장·버스 노선 정보는 아직 연동하지 않습니다.

간단한 미리보기: `cd web && python3 -m http.server 8000` → `http://localhost:8000/`

### Flutter 모바일 앱

`mobile/`은 Android와 iOS에서 [운영 지도](https://app.bluewaikiki.top/bluewaikiki_map/)를 시스템 WebView로 여는 Flutter 프로젝트입니다. 지도를 사용하려면 네트워크 연결이 필요합니다. 지도 변경은 웹 배포 후 새로 열 때 반영되며 앱 코드 변경 시에는 앱을 다시 빌드합니다.

```sh
cd mobile
flutter pub get
flutter run
```

- Flutter 3.50.4 및 Dart 3.14.4 기준입니다. Android는 SDK 24 이상, iOS는 15 이상을 대상으로 합니다.
- 양쪽 앱 식별자는 `top.bluewaikiki.map`입니다. Android 뒤로가기는 열린 패널, 3D 시점, 웹 방문 기록 순서로 처리합니다.
- Android는 Android SDK와 JDK 17 이상, iOS는 macOS와 Xcode가 필요합니다. 배포용 키와 개발팀은 저장소에 포함하지 않습니다. 스토어 배포 전에 각 플랫폼의 서명을 설정하세요.
- 웹 지도와 같은 위치 권한 정책을 따릅니다. 현재 앱에는 네이티브 위치 권한 요청이 포함되지 않습니다.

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

- 브라우저의 위치 정책이 허용되는 경우 오른쪽 **내 위치** 버튼을 눌렀을 때만 브라우저에 한 번 위치를 요청합니다. 허용하면 파란 점과 정확도 범위를 그리고, **숨기기** 또는 페이지 이동으로 지울 수 있습니다. 자동 위치를 저장하거나 계속 추적하지 않습니다. 사이트에서 위치 사용을 차단한 경우 같은 버튼으로 좌표 검색을 엽니다. 지도 타일 요청에는 일반 지도처럼 표시 중인 대략적인 타일 범위가 포함될 수 있습니다.
- 국내 차선 부가 데이터: © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright). Geofabrik [South Korea 2026-12-11 데이터](https://download.geofabrik.de/asia/south-korea.html)에서 차선 수가 있는 Way 96,102개를 추출했습니다(2026-12-11 21:21:20 UTC). OpenFreeMap way ID가 맞는 경우에만 적용합니다. 태그가 없거나 새로 바뀐 Way의 수치는 추정입니다. 배포된 부가 데이터와 라이선스는 `web/data/osm-lanes/`에 있으며, 생성 방법은 `tools/build-osm-lane-index.py`에 있습니다.

#### 운영 리버스 프록시의 위치 권한

브라우저는 응답 헤더 `Permissions-Policy: ... geolocation=()`가 있으면 위치 요청을 막습니다. 운영 Caddy의 **기존 헤더 규칙**에서 `/bluewaikiki_map/`, `/bluewaikiki_map/index.html`의 문서 응답만 `geolocation=(self)`로 분리해야 합니다. 모든 다른 경로와 카메라·마이크 등 다른 지시어는 유지합니다. 이미 있는 정책을 바꿔야 하며 서로 충돌하는 동일 헤더를 하나 더 붙이면 안 됩니다. 변경 전 설정을 검증하고, 변경 후 두 지도 경로에서 `(self)`, 무관한 앱에서 `()`가 하나만 반환되는지 확인합니다.
