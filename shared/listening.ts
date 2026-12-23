export const levelInterval = 60 * 60 * 1000;

export function listeningLevel(ms: number) {
  return 1 + Math.floor(ms / levelInterval);
}

export function listeningTime(ms: number) {
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return (hours ? hours + " 小时 " : "") + (minutes ? minutes + " 分 " : "") + seconds % 60 + " 秒";
}
