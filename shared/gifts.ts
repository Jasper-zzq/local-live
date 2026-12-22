export const gifts = [
  { id: "heart", name: "心动电波", color: "#ff638a" },
  { id: "vinyl", name: "黄金唱片", color: "#ffbd4f" },
  { id: "rocket", name: "星际火箭", color: "#50d7ff" },
  { id: "crown", name: "加冕时刻", color: "#ff9547" },
  { id: "planet", name: "梦幻星环", color: "#af91ff" },
  { id: "gem", name: "极光钻石", color: "#42f8de" },
  { id: "bolt", name: "高压闪电", color: "#ffe749" },
  { id: "headset", name: "霓虹耳机", color: "#ef75ff" },
  { id: "star", name: "流星雨", color: "#8cbaff" },
  { id: "disco", name: "午夜舞池", color: "#70f7ff" },
  { id: "fireworks", name: "绚烂烟花", color: "#ff93ca", noto: "1f386" },
  { id: "bouquet", name: "浪漫花束", color: "#ff7ab2", noto: "1f490" },
  { id: "fire", name: "燃爆全场", color: "#ff8c36", noto: "1f525" },
  { id: "cheers", name: "庆功香槟", color: "#d1fa68", noto: "1f37e" },
  { id: "guitar", name: "摇滚之夜", color: "#ff6549", noto: "1f3b8" },
  { id: "whale", name: "极光鲸跃", color: "#64efff", scene: true },
  { id: "phoenix", name: "焚天凤凰", color: "#ffac46", scene: true },
  { id: "racer", name: "赛博狂飙", color: "#fe65d6", scene: true },
  { id: "express", name: "云端列车", color: "#ffd883", scene: true },
  { id: "castle", name: "花火城堡", color: "#cba1ff", scene: true },
] as const;
export type GiftId = (typeof gifts)[number]["id"];
export const comboWindow = 2000;
export const findGift = (id: string) => gifts.find(gift => gift.id === id);
