<!-- @[slide.zip] 첨부 -->

# 목표

첨부한 slide.zip의 HTML 슬라이드들을 분석하여 하나의 report.pptx를 생성하라.

생성된 PPT는 이미지 기반이 아니라 PowerPoint의 편집 가능한 객체(Text, Shape, Table, Picture)로 구성되어야 한다.

HTML을 캡처하거나 PDF를 삽입하는 방식은 허용하지 않는다.

---

# 기술 스택

- Node.js + TypeScript
- pnpm
- Playwright
- PptxGenJS

Python이 필요한 경우에만 uv 가상환경을 사용한다.

---

# 구현 방식

다음 아키텍처를 따른다.

HTML
→ Playwright(Render)
→ Layout Extractor
→ SlideModel(JSON)
→ PPT Renderer
→ report.pptx

HTML을 직접 PPT로 렌더링하지 말고 반드시 SlideModel을 거친다.

---

# 추출 정보

Playwright에서

- getBoundingClientRect()
- getComputedStyle()

을 이용하여

- 위치
- 크기
- 텍스트
- 폰트
- 색상
- Border
- Radius

를 추출한다.

OCR는 사용하지 않는다.

---

# HTML 매핑

div → Shape

h1~h6 → TextBox

p/span → Text

table → PPT Table

img → Picture

svg → SVG(불가능하면 PNG)

---

# 요구사항

- 범용 엔진으로 작성한다.
- 슬라이드 번호별 하드코딩 금지
- HTML 구조 변경에도 동작하도록 구현
- 컴포넌트(Header/Card/Table/Footer)로 분리
- README 작성
- 테스트 코드 작성

---

# 개발 순서

1. 프로젝트 생성
2. ZIP 읽기
3. Playwright 렌더링
4. SlideModel 생성
5. PPT Renderer 구현
6. 전체 슬라이드 생성
7. 리팩토링

작업은 단계별로 진행하고, 각 단계가 완료될 때마다 동작 가능한 상태를 유지한다.

먼저 ZIP 구조를 분석하고 구현 계획을 제시한 후 코드를 작성하라.
이해가 불분명한 부분은 구현하지 말고 질문하라.