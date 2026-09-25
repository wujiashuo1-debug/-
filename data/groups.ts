import type { ProjectGroup } from "@/types/domain";
export const groups: ProjectGroup[] = [
  {
    id: "ETSY",
    description: "让创意走进全球市场",
    role: "创意运营 / AI 辅助设计",
    tasks: ["竞品调研", "选品分析", "Listing 优化", "AI 辅助设计", "数据整理"],
  },
  {
    id: "Amazon",
    description: "用数据发现商业机会",
    role: "市场研究 / 数据分析",
    tasks: ["产品调研", "市场分析", "数据分析", "竞品研究"],
  },
  {
    id: "AIGC",
    description: "把想象变成可见的作品",
    role: "内容创作 / 工具探索",
    tasks: ["AI 内容创作", "图片设计", "视频创意", "AI 工具测试", "内容策划"],
  },
];
