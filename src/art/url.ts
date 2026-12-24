/** 그림 파일의 주소. 파일 하나짜리 HTML(npm run single)에서는 안에 든 data: 주소로 바꿔 준다 */
export const artUrl = (path: string): string => (globalThis as { __ART?: Record<string, string> }).__ART?.[path] ?? path;
