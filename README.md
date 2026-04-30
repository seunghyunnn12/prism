# Prism

> 한 질문이 여러 AI를 거치며 각자의 색으로 분광되는 멀티 AI 워크스페이스.
> A multi-AI workspace where one question fans out across providers and you compare, debate, or refine the answers.

## 무엇

Claude · ChatGPT · Gemini를 한 화면에서 협업시키는 개발자용 채팅 워크스페이스. 4가지 모드로 동시에 또는 순차적으로 호출합니다.

| 모드 | 동작 |
|---|---|
| **Solo** | 단일 AI와 1:1 대화 |
| **Parallel** | 같은 질문을 여러 AI에 동시 발사 → 컬럼으로 비교 |
| **Debate** | 순차 호출. 두 번째부터는 앞 답변을 보고 비평·보완 |
| **Pipeline** | 정제 체인. 각 AI가 직전 결과를 다듬어 최종 산출물 도출 |

## 핵심 특징

- **BYOK (Bring Your Own Key)** — 키는 사용자 브라우저의 localStorage에만 저장. 서버는 매 요청마다 받기만 하고 기록·보관하지 않음.
- **스트리밍** — 모든 응답이 실시간 토큰 스트림. Esc로 즉시 취소.
- **마크다운 + 코드 하이라이팅** — `react-markdown` + `rehype-highlight`로 풀 마크다운 렌더, 터미널 톤 syntax 컬러
- **다중 대화 + 영속화** — 새로고침해도 모든 대화 유지 (localStorage). 더블클릭으로 이름 변경.
- **메시지별 토큰·비용 표시** — provider별 단가 기반 자동 산정
- **모바일 반응형** — 좁은 화면에선 사이드바가 drawer로 전환
- **한국어 우선** — 시스템 프롬프트가 모호한 경우 한국어 응답 디폴트

## 기술 스택

- **Next.js 16** (App Router) + **React 19** + **TypeScript** (strict)
- **Tailwind CSS v4** + **shadcn/ui**
- **Pretendard** (한글) + **JetBrains Mono** (UI/코드)
- **Anthropic SDK** (`@anthropic-ai/sdk`) · **OpenAI SDK** (`openai`) · **Google Gen AI SDK** (`@google/genai`)
- 백엔드: Next.js Route Handler가 BYOK 프록시 역할 (NDJSON 스트림)

## 시작하기

```bash
npm install
npm run dev
```

http://localhost:3000 → 좌하단 ⚙️로 API 키 등록 → 메시지 송신.

키 발급:
- Claude: <https://console.anthropic.com/settings/keys>
- ChatGPT: <https://platform.openai.com/api-keys>
- Gemini: <https://aistudio.google.com/apikey>

## 키보드 단축키

| 키 | 동작 |
|---|---|
| `↵` | 송신 (IME 작성 중에는 안전하게 무시) |
| `⇧↵` | 줄바꿈 |
| `⌘/Ctrl + ↵` | IME 무시하고 강제 송신 |
| `Esc` | 스트리밍 취소 |
| `⌘/Ctrl + ,` | Settings 토글 |

## 디렉토리 구조 (요약)

```
app/
  api/chat/route.ts        # 멀티 provider 스트리밍 프록시 (NDJSON)
  layout.tsx, page.tsx     # 워크스페이스 셸
components/workspace/
  center-pane.tsx          # 메시지 + 컴포저
  parallel-row.tsx         # Parallel 모드 다중 컬럼
  message-bubble.tsx       # 일반 메시지
  message-content.tsx      # 마크다운 렌더러 (커스텀 컴포넌트)
  failure-block.tsx        # 에러/취소 마커 + 재시도
  left-sidebar.tsx         # 대화 목록 + 모드 선택
  right-sidebar.tsx        # 활성 AI · 비용 · API 키 상태
  settings-dialog.tsx      # BYOK 키 등록
hooks/
  use-chat.ts              # 메시지 상태 + 스트리밍 + 재시도/취소
  use-conversations.ts     # 멀티 대화 메타 + 활성 ID
lib/
  ai-providers.ts          # provider 정의 + Message 타입
  api-keys.ts              # localStorage BYOK 저장소
  conversations.ts         # 대화 메타 영속화
  pricing.ts               # provider별 토큰 단가 + 비용 계산
  export.ts                # 대화 → Markdown 직렬화
```

## 로드맵

- [x] Phase 1: Solo 모드 + Claude
- [x] Phase 2: ChatGPT, Gemini 추가
- [x] Phase 3: Parallel 모드 (동시 호출 + 컬럼 비교)
- [x] Phase 4: Debate / Pipeline 모드
- [ ] Phase 5: 백엔드 (인증 + 구독 결제 + 서버 키 관리)

## 라이선스

비공개 — 추후 결정.
