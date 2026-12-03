import { BookOpen,Box, Code2,Database,Globe,Layers,} from "lucide-react";

export const DEFAULT_TRACK_ID = "10000000-0000-0000-0000-000000000001";

export const CATEGORY_THEMES = {
  "Programming Fundamentals (Java)": {
    accent: "bg-[#7056ED]",
    border: "border-purple-300",
    badge: "bg-purple-50 text-[#7056ED] border-purple-200",
    icon: Code2,
  },
  "Object-Oriented Programming and Java": {
    accent: "bg-[#7056ED]",
    border: "border-purple-300",
    badge: "bg-purple-50 text-[#7056ED] border-purple-200",
    icon: Layers,
  },
  "Database Management": {
    accent: "bg-[#7056ED]",
    border: "border-purple-300",
    badge: "bg-purple-50 text-[#7056ED] border-purple-200",
    icon: Database,
  },
  "Networking and API Development": {
    accent: "bg-[#7056ED]",
    border: "border-purple-300",
    badge: "bg-purple-50 text-[#7056ED] border-purple-200",
    icon: Globe,
  },
  "Spring Boot, Testing and Deployment": {
    accent: "bg-[#7056ED]",
    border: "border-purple-300",
    badge: "bg-purple-50 text-[#7056ED] border-purple-200",
    icon: Box,
  },
  "Java Collections and Problem Solving": {
    accent: "bg-[#7056ED]",
    border: "border-purple-300",
    badge: "bg-purple-50 text-[#7056ED] border-purple-200",
    icon: BookOpen,
  },
};

export const DEFAULT_THEME = {
  accent: "bg-[#7056ED]",
  border: "border-purple-300",
  badge: "bg-purple-50 text-[#7056ED] border-purple-200",
  icon: Code2,
};

const MASTERED_STATUSES = new Set(["COMPLETED", "MASTERED"]);
const UNLOCKED_STATUSES = new Set(["UNLOCKED", "AVAILABLE", "IN_PROGRESS"]);

export function normalizeStatus(status) {
  return (status || "LOCKED").toUpperCase();
}

export function isMastered(status) {
  return MASTERED_STATUSES.has(normalizeStatus(status));
}

export function isUnlocked(status) {
  return UNLOCKED_STATUSES.has(normalizeStatus(status));
}

export function getStatusCounts(nodes) {
  return nodes.reduce(
    (counts, node) => {
      if (isMastered(node.status)) counts.mastered += 1;
      if (isUnlocked(node.status)) counts.unlocked += 1;
      return counts;
    },
    { mastered: 0, unlocked: 0 }
  );
}

export function getRelatedSkillNames(skill, nodes, edges, direction) {
  if (!skill) return [];

  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const isPrerequisite = direction === "prerequisites";
  return edges
    .filter((edge) =>
      isPrerequisite
        ? edge.dependentSkillId === skill.id
        : edge.prerequisiteSkillId === skill.id
    )
    .map((edge) =>
      nodeById.get(
        isPrerequisite ? edge.prerequisiteSkillId : edge.dependentSkillId
      )?.name
    )
    .filter(Boolean);
}

export function calculateCategoryLayout(nodes, edges) {
  if (!nodes.length) return [];

  const categoryById = new Map(
    nodes.map((node) => [node.id, node.categoryName || "General"])
  );
  const prerequisites = new Map(nodes.map((node) => [node.id, []]));

  edges.forEach((edge) => {
    const sourceCategory = categoryById.get(edge.prerequisiteSkillId);
    const targetCategory = categoryById.get(edge.dependentSkillId);
    if (sourceCategory && sourceCategory === targetCategory) {
      prerequisites.get(edge.dependentSkillId)?.push(edge.prerequisiteSkillId);
    }
  });

  const ranks = new Map();
  function getRank(id, visited = new Set()) {
    if (ranks.has(id)) return ranks.get(id);
    if (visited.has(id)) return 0;
    visited.add(id);

    const parents = prerequisites.get(id) || [];
    const rank = parents.length
      ? Math.max(...parents.map((parent) => getRank(parent, new Set(visited)))) + 1
      : 0;
    ranks.set(id, rank);
    return rank;
  }

  nodes.forEach((node) => getRank(node.id));

  const categories = [...new Set(nodes.map((node) => node.categoryName || "General"))];
  const nodesByCategory = new Map(categories.map((category) => [category, []]));
  nodes.forEach((node) =>
    nodesByCategory.get(node.categoryName || "General")?.push(node)
  );

  const nodeWidth = 280;
  const nodeHeight = 100;
  const gapX = 90;
  const gapY = 28;
  const laneGap = 50;
  const positions = [];
  let currentY = 60;

  categories.forEach((category) => {
    const columns = new Map();
    (nodesByCategory.get(category) || []).forEach((node) => {
      const rank = ranks.get(node.id) || 0;
      if (!columns.has(rank)) columns.set(rank, []);
      columns.get(rank).push(node);
    });

    let maxRows = 1;
    columns.forEach((column, rank) => {
      column.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      maxRows = Math.max(maxRows, column.length);
      column.forEach((node, row) => {
        positions.push({
          id: node.id,
          x: 60 + rank * (nodeWidth + gapX),
          y: currentY + row * (nodeHeight + gapY),
        });
      });
    });

    currentY += maxRows * (nodeHeight + gapY) + laneGap;
  });

  return positions;
}
