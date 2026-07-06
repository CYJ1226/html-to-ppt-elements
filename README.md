# HTML to PowerPoint (PPTX) Converter

이 프로젝트는 HTML 형식으로 제작된 슬라이드들을 분석하여, 이미지 캡처나 PDF 삽입 방식 대신 PowerPoint의 **편집 가능한 네이티브 객체(Text, Shape, Table, Picture)**로 구성된 단일 `report.pptx` 프레젠테이션 파일을 생성하는 범용 변환 엔진입니다.

---

## 1. 아키텍처 및 구현 방식

이 프로젝트는 다음과 같은 단계별 파이프라인 아키텍처를 구현하고 있습니다:

```
HTML 슬라이드 
  → Playwright (Headless Browser 렌더링)
  → Layout Extractor (DOM 및 Computed Style 분석)
  → SlideModel (구조화된 JSON 스키마 데이터 생성)
  → PPT Renderer (PptxGenJS API 호출 및 인치 단위 스케일링)
  → report.pptx (PowerPoint 파일 저장)
```

1. **Playwright 렌더링**: 로컬의 HTML 파일 목록을 스캔하고 정렬된 순서대로 브라우저에 가상 로드합니다.
2. **Layout Extractor**:
   - 브라우저 컨텍스트 내에서 `getBoundingClientRect()`와 `getComputedStyle()`을 사용하여 각 HTML 요소의 위치, 크기, 텍스트, 폰트, 색상, Border, Radius 속성을 정밀하게 추출합니다.
   - 투명하고 배경색/경계선/텍스트가 없는 레이아웃 전용 `div`는 필터링하여 프레젠테이션의 객체 수와 복잡성을 최적화합니다.
   - **테이블(`<table>`)**: 하위 셀들의 정보와 텍스트를 구조화된 2차원 셀 배열로 수집하며, 셀 병합(`colspan`, `rowspan`) 및 스타일 정보를 함께 추출합니다.
   - **SVG/이미지**: 일반 `img` 태그 및 `svg` 벡터 그래픽 요소를 감지하여 Playwright의 개별 엘리먼트 캡처 기술을 사용해 고해상도 PNG 파일로 임시 저장하고 삽입합니다.
3. **SlideModel (JSON)**: 수집된 모든 요소가 플랫폼 독립적인 구조화된 JSON 규격(`slide_models_debug.json`)으로 저장됩니다.
4. **PPT Renderer**:
   - `PptxGenJS`를 이용해 SlideModel 데이터를 바탕으로 프레젠테이션을 빌드합니다.
   - HTML의 픽셀 좌표(`px`)를 슬라이드 비율에 맞추어 PowerPoint의 인치(`inch`) 좌표계로 선형 매핑합니다.
   - 텍스트 크기 역시 적절한 스케일을 통해 포인트(`pt`) 단위로 자동 변환합니다.
   - 추출한 `zIndex`를 기준으로 정렬한 뒤 그리므로, 배경 도형이 먼저 배치되고 텍스트 및 테이블이 그 위에 겹쳐서 자연스럽게 표현됩니다.

---

## 2. 기술 스택

- **Runtime**: Node.js v24 LTS
- **Language**: TypeScript (ESM)
- **Package Manager**: pnpm (v11.9.0)
- **Browser Control**: Playwright (Headless Chromium)
- **PPTX Generation**: PptxGenJS
- **Test Framework**: Vitest

---

## 3. 프로젝트 구조

```
img-to-slide/
├── dist/                     # TypeScript 컴파일 결과물
├── slide_extracted/          # slide.zip이 압축 해제된 슬라이드 HTML 폴더
├── src/
│   ├── types.ts              # SlideModel 및 공통 타입 정의
│   ├── extractor.ts          # Playwright 기반 레이아웃 추출기
│   ├── renderer.ts           # PptxGenJS 기반 PPTX 빌더 및 렌더러
│   └── index.ts              # 전체 파이프라인 연동 메인 제어 스크립트
├── test/
│   └── pipeline.test.ts      # 단위 테스트 (Vitest)
├── temp_images/              # 변환 과정에서 생성된 SVG/이미지 스크린샷 임시 저장소
├── package.json              # 패키지 설정 및 스크립트
├── tsconfig.json             # TypeScript 설정 파일
└── README.md                 # 프로젝트 설명 문서
```

---

## 4. 설치 및 실행 방법

### 1) 의존성 설치
```bash
# Node 및 pnpm 환경이 구성되어 있는지 확인한 후 의존성을 설치합니다.
pnpm install
```

### 2) Playwright 브라우저 바이너리 설치
```bash
pnpm exec playwright install chromium
```

### 3) 파이프라인 빌드 및 프레젠테이션 생성
```bash
# TypeScript 소스 빌드 및 report.pptx 생성을 한 번에 실행합니다.
pnpm start
```
실행이 완료되면 루트 경로에 `report.pptx` 파일과 디버깅을 위한 `slide_models_debug.json` 파일이 생성됩니다.

---

## 5. 테스트 코드 실행

핵심 헬퍼 함수(색상 파서, 슬라이드 경로 정렬 등)들의 무결성을 보장하기 위한 테스트 코드가 준비되어 있습니다.

```bash
pnpm test
```
