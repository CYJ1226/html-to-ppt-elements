# HTML to PowerPoint Conversion Plan

이 프로젝트는 `slide.zip`에 포함된 HTML 슬라이드들을 분석하여, PowerPoint의 편집 가능한 객체(Text, Shape, Table, Picture)로 구성된 `report.pptx`를 생성하는 것을 목표로 합니다.

## 1. 아키텍처 개요

다음과 같은 파이프라인 아키텍처를 구현합니다.

```mermaid
graph TD
    HTML[HTML Slides] -->|Playwright Render| PW[Playwright Browser]
    PW -->|DOM & Style Extraction| LE[Layout Extractor]
    LE -->|JSON Schema| SM[SlideModel JSON]
    SM -->|PptxGenJS| PR[PPT Renderer]
    PR -->|Output| PPTX[report.pptx]
```

1. **HTML Loader & Playwright Render**:
   - 로컬의 HTML 파일 목록을 스캔하고 정렬합니다 (예: `2-1.html`, ..., `6-2.html`).
   - Playwright를 사용해 Headless 브라우저에 각 HTML 파일을 로드합니다.
2. **Layout Extractor**:
   - 브라우저 컨텍스트 내에서 실행되는 스크립트를 통해 DOM 요소를 분석합니다.
   - 각 요소의 `getBoundingClientRect()`, `getComputedStyle()`을 호출하여 절대적인 위치, 크기, 스타일 정보를 추출합니다.
   - 불필요한 Wrapper 요소(크기가 0이거나, 배경/테두리/텍스트가 없는 투명한 레이아웃 전용 div 등)를 필터링합니다.
   - SVG의 경우 스크린샷 기능을 이용해 PNG 파일로 캡처하고, 일반 이미지(`img`)와 함께 로컬 리소스로 저장합니다.
3. **SlideModel (JSON)**:
   - 추출된 레이아웃 및 스타일 정보를 구조화된 JSON 데이터 모델로 매핑합니다.
   - 이 모델은 플랫폼 독립적이며, PPT 렌더러가 쉽게 이해할 수 있는 규격으로 설계됩니다.
4. **PPT Renderer**:
   - `PptxGenJS`를 이용해 SlideModel JSON 데이터를 기반으로 PPTX 문서를 구성합니다.
   - HTML 좌표(px)를 PowerPoint 좌표(인치)로 비율에 맞춰 변환합니다.
   - 각 SlideModel 요소를 PPTX의 Shape, Text, Table, Picture 객체로 변환하여 배치합니다.

---

## 2. SlideModel JSON 스키마 설계

각 슬라이드 및 슬라이드를 구성하는 요소들을 정의하는 스키마입니다.

```typescript
export interface SlideModel {
  title: string;
  width: number;  // HTML 기준 width (예: 900)
  height: number; // HTML 기준 height (예: 1260)
  elements: SlideElement[];
}

export type SlideElementType = 'shape' | 'text' | 'table' | 'image';

export interface SlideElement {
  id: string;
  type: SlideElementType;
  x: number;      // px
  y: number;      // px
  w: number;      // px
  h: number;      // px
  zIndex: number;
  
  // 공통 스타일
  backgroundColor?: string; // hex or rgba
  border?: {
    color: string;
    width: number; // px
    style: string; // 'solid' | 'dashed' etc.
  };
  borderRadius?: number; // px
  opacity?: number;
  
  // 텍스트 전용 속성
  text?: string;
  textStyle?: {
    color: string;
    fontSize: number;    // pt (또는 px에서 변환)
    fontFamily: string;
    fontWeight: string;  // 'bold' | 'normal' 등
    textAlign: 'left' | 'center' | 'right' | 'justify';
    verticalAlign?: 'top' | 'middle' | 'bottom';
    lineHeight?: number;
  };
  
  // 이미지 전용 속성
  imagePath?: string; // 임시 저장된 이미지 경로 또는 base64
  
  // 테이블 전용 속성
  tableData?: TableCell[][];
}

export interface TableCell {
  text: string;
  backgroundColor?: string;
  color?: string;
  fontSize?: number;
  fontWeight?: string;
  textAlign?: 'left' | 'center' | 'right';
  colspan?: number;
  rowspan?: number;
  border?: {
    top?: string;
    bottom?: string;
    left?: string;
    right?: string;
  };
}
```

---

## 3. HTML 요소 매핑 상세 전략

| HTML Element | SlideElement Type | PPTX Object | 매핑 규칙 및 고려사항 |
| :--- | :--- | :--- | :--- |
| **`div`** | `shape` | `Shape` | - 배경색이 존재하거나 border가 있는 경우만 Shape로 추출.<br>- 투명하고 경계가 없는 layout div는 무시하여 PPTX 복잡도 최소화.<br>- 만약 텍스트 노드가 직계 자식으로 존재하면 별도의 `text` 요소로 분리 추출. |
| **`h1` ~ `h6`** | `text` | `TextBox` (또는 Text) | - 제목 텍스트 객체로 변환.<br>- 폰트 크기, 색상, 정렬 방식 매핑. |
| **`p`, `span`** | `text` | `TextBox` (또는 Text) | - 본문 텍스트 객체로 변환.<br>- 인라인 스타일 및 부모 스타일의 계층적 반영 필요. |
| **`table`** | `table` | `Table` | - 전체 테이블 위치 및 크기 추출.<br>- `tr`, `td`를 순회하며 텍스트 및 개별 셀의 배경색/테두리 정보를 2차원 배열로 구성.<br>- PptxGenJS의 `addTable` API를 사용해 편집 가능한 테이블로 렌더링. |
| **`img`** | `image` | `Picture` | - 이미지 경로를 분석하여 로컬 이미지 파일을 복사하거나 base64로 획득.<br>- `addPicture`를 사용하여 적절한 크기로 삽입. |
| **`svg`** | `image` | `Picture` | - SVG 요소를 Playwright의 `locator().screenshot()`을 사용해 임시 PNG 파일로 저장.<br>- 저장된 PNG 파일을 `Picture`로 삽입하여 완벽한 벡터/렌더링 재현 및 PPTX 내 수정 보장. |

---

## 4. 좌표계 및 단위 변환

HTML 슬라이드는 일반적으로 픽셀(`px`) 단위를 사용하지만, PptxGenJS는 인치(`inch`) 단위를 사용합니다.

- **슬라이드 규격 정의**:
  - A4 세로 규격인 `Width: 8.5 inch`, `Height: 11.9 inch` 수준의 커스텀 레이아웃을 PptxGenJS에 정의합니다.
  - HTML 컨테이너(예: `.slide-portrait`)의 너비와 높이를 획득합니다 (기본 900px * 1260px).
- **좌표 변환**:
  - `scaleX = 8.5 / slideWidthPx`
  - `scaleY = 11.9 / slideHeightPx`
  - PPTX X = `htmlX * scaleX`
  - PPTX Y = `htmlY * scaleY`
  - PPTX Width = `htmlWidth * scaleX`
  - PPTX Height = `htmlHeight * scaleY`
- **텍스트 폰트 크기 변환**:
  - HTML의 폰트 크기(px)를 포인트(pt) 단위로 변환합니다.
  - 대략 `pt = px * 72 / 96` (또는 브라우저 기본 폰트 스케일 고려). PPT에 맞는 적절한 비율로 변환합니다.

---

## 5. 단계별 개발 계획

- **1단계**: 프로젝트 생성 및 개발 환경 구축 (pnpm init, tsconfig, packages 설치)
- **2단계**: Playwright 기반 레이아웃 추출 엔진 (Layout Extractor) 구현
- **3단계**: SlideModel JSON 파일 구조화 및 모듈화
- **4단계**: PPT Renderer 구현
- **5단계**: 전체 슬라이드 생성 및 이미지 추출(SVG 캡처 포함) 파이프라인 연동
- **6단계**: 테스트 및 리팩토링, README.md 작성
